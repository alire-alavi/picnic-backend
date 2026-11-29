import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common'
import {
  Prisma,
  ProcurementAction,
  ProcurementScope,
  UserStatus,
} from '@prisma/client'
import { createHash, randomBytes } from 'node:crypto'
import { runCartTransaction } from '../orders/cart-transaction'
import { PrismaService } from '../prisma/prisma.service'

export const PROCUREMENT_TOKEN_PREFIX = 'picnic_tool_'
const validBuyerStatuses = [UserStatus.ACTIVE, UserStatus.INCOMPLETE]
const visibleToolFields = {
  id: true,
  name: true,
  scopes: true,
  createdAt: true,
  expiresAt: true,
  revokedAt: true,
} satisfies Prisma.ProcurementToolSelect

function hashToken(token: string) {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

@Injectable()
export class ProcurementService {
  constructor(private readonly prisma: PrismaService) {}

  async grant(buyerId: string, name: string, scopes: ProcurementScope[]) {
    const label = name.trim()
    if (label.length < 1 || label.length > 100 || scopes.length === 0) {
      throw new BadRequestException(
        'Enter a tool name and select at least one permission',
      )
    }
    const buyer = await this.prisma.user.findFirst({
      where: { id: buyerId, profileStatus: { in: validBuyerStatuses } },
      select: { id: true },
    })
    if (!buyer) throw new UnauthorizedException()

    const token =
      PROCUREMENT_TOKEN_PREFIX + randomBytes(32).toString('base64url')
    const tool = await this.prisma.procurementTool.create({
      data: {
        buyerId,
        name: label,
        scopes: [...new Set(scopes)],
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
      select: visibleToolFields,
    })
    return { tool, token }
  }

  list(buyerId: string) {
    return this.prisma.procurementTool.findMany({
      where: { buyerId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: visibleToolFields,
    })
  }

  async revoke(buyerId: string, toolId: string) {
    const tool = await this.prisma.procurementTool.findUnique({
      where: { id: toolId, buyerId },
      select: visibleToolFields,
    })
    if (!tool) throw new NotFoundException('Procurement tool not found')
    await this.prisma.procurementTool.updateMany({
      where: { id: toolId, buyerId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    return this.prisma.procurementTool.findUniqueOrThrow({
      where: { id: toolId, buyerId },
      select: visibleToolFields,
    })
  }

  activity(buyerId: string, before?: string) {
    return this.prisma.procurementActivity.findMany({
      where: {
        tool: { buyerId },
        ...(before && { createdAt: { lt: new Date(before) } }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 25,
      include: { tool: { select: visibleToolFields } },
    })
  }

  async authenticate(token: string) {
    if (!/^picnic_tool_[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new UnauthorizedException('Invalid procurement token')
    }
    const tool = await this.prisma.procurementTool.findUnique({
      where: {
        tokenHash: hashToken(token),
        revokedAt: null,
        expiresAt: { gt: new Date() },
        buyer: { profileStatus: { in: validBuyerStatuses } },
      },
      select: { id: true, buyerId: true, scopes: true },
    })
    if (!tool)
      throw new UnauthorizedException(
        'Expired or unauthorized procurement token',
      )
    return tool
  }

  async recordOrderChange<T>(
    buyerId: string,
    toolId: string,
    scope: ProcurementScope,
    action: ProcurementAction,
    apply: (
      tx: Prisma.TransactionClient,
    ) => Promise<{ orderId: string; value: T } | null>,
  ): Promise<T> {
    return runCartTransaction(this.prisma, async (tx) => {
      // Order delegated writes for a buyer and keep revocation atomic with each write.
      const grants = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT t.id FROM "ProcurementTool" t
        JOIN "User" u ON u.id = t."buyerId"
        WHERE t.id = ${toolId} AND t."buyerId" = ${buyerId}
          AND t."revokedAt" IS NULL AND t."expiresAt" > now()
          AND ${scope}::"ProcurementScope" = ANY(t.scopes)
          AND u."profileStatus" IN ('ACTIVE', 'INCOMPLETE')
        FOR UPDATE OF u, t
      `
      if (grants.length === 0)
        throw new UnauthorizedException('Procurement access has ended')
      const updated = await apply(tx)
      if (!updated) throw new NotFoundException('Cart not found')
      await tx.procurementActivity.create({
        data: { toolId, action, orderId: updated.orderId },
      })
      return updated.value
    })
  }
}
