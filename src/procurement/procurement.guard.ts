import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { GqlExecutionContext } from '@nestjs/graphql'
import type { Request } from 'express'
import { ProcurementScope } from '@prisma/client'
import { GqlAuthGuard } from '../auth/gql-auth.guard'
import {
  PROCUREMENT_TOKEN_PREFIX,
  ProcurementService,
} from './procurement.service'

export interface BuyerContext {
  req: Request & {
    user: { userId: string; role?: string }
    procurementActor?: { userId: string; toolId: string }
  }
}

export function getBuyerActor(req: BuyerContext['req']) {
  return req.procurementActor ?? { userId: req.user.userId, toolId: undefined }
}

export const ProcurementPermission =
  Reflector.createDecorator<ProcurementScope>()

@Injectable()
export class ProcurementGuard extends GqlAuthGuard {
  constructor(
    private readonly procurement: ProcurementService,
    private readonly reflector: Reflector,
  ) {
    super()
  }

  getRequest(context: ExecutionContext): BuyerContext['req'] {
    return GqlExecutionContext.create(context).getContext<BuyerContext>().req
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = this.getRequest(context)
    const token = /^Bearer +([^ ]+)$/i.exec(
      request.headers.authorization ?? '',
    )?.[1]
    if (!token?.startsWith(PROCUREMENT_TOKEN_PREFIX)) {
      return Boolean(await super.canActivate(context))
    }

    const tool = await this.procurement.authenticate(token)
    const requiredScope = this.reflector.get(
      ProcurementPermission,
      context.getHandler(),
    )
    if (!requiredScope || !tool.scopes.includes(requiredScope)) {
      throw new ForbiddenException(
        'Procurement tool lacks the required permission',
      )
    }
    request.procurementActor = { userId: tool.buyerId, toolId: tool.id }
    return true
  }
}
