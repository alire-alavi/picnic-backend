import { ForbiddenException, UseGuards } from '@nestjs/common'
import {
  Args,
  Context,
  GraphQLISODateTime,
  ID,
  Mutation,
  Query,
  Resolver,
} from '@nestjs/graphql'
import { ProcurementScope } from '@prisma/client'
import { UserRole } from '../auth/decorators/roles.decorator'
import { GqlAuthGuard } from '../auth/gql-auth.guard'
import type { BuyerContext } from './procurement.guard'
import {
  ProcurementActivity,
  ProcurementGrant,
  ProcurementTool,
} from './procurement.model'
import { ProcurementService } from './procurement.service'

@Resolver()
@UseGuards(GqlAuthGuard)
export class ProcurementResolver {
  constructor(private readonly procurement: ProcurementService) {}

  @Query(() => [ProcurementTool])
  procurementTools(@Context() { req }: BuyerContext) {
    return this.procurement.list(req.user.userId)
  }

  @Mutation(() => ProcurementGrant)
  grantProcurementTool(
    @Context() { req }: BuyerContext,
    @Args('name') name: string,
    @Args('scopes', { type: () => [ProcurementScope] })
    scopes: ProcurementScope[],
  ) {
    return this.procurement.grant(req.user.userId, name, scopes)
  }

  @Mutation(() => ProcurementTool)
  revokeProcurementTool(
    @Context() { req }: BuyerContext,
    @Args('id', { type: () => ID }) id: string,
  ) {
    return this.procurement.revoke(req.user.userId, id)
  }

  @Query(() => [ProcurementActivity])
  procurementActivity(
    @Context() { req }: BuyerContext,
    @Args('buyerId', { type: () => ID, nullable: true }) buyerId?: string,
    @Args('before', { type: () => GraphQLISODateTime, nullable: true })
    before?: Date,
  ) {
    const { userId, role } = req.user
    if (
      buyerId &&
      buyerId !== userId &&
      role !== UserRole.ADMIN &&
      role !== UserRole.SUPER_ADMIN
    ) {
      throw new ForbiddenException()
    }
    return this.procurement.activity(buyerId ?? userId, before?.toISOString())
  }
}
