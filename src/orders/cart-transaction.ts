import { ConflictException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { setTimeout } from 'node:timers/promises'
import { PrismaService } from '../prisma/prisma.service'

export async function runCartTransaction<T>(
  prisma: PrismaService,
  update: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  for (const delay of [0, 10, 30, 60]) {
    if (delay > 0) await setTimeout(delay)
    try {
      return await prisma.$transaction(update, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      })
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        (error.code !== 'P2034' && !isGuestCartCollision(error))
      ) {
        throw error
      }
    }
  }
  throw new ConflictException('The cart is busy. Try the change again.')
}

function isGuestCartCollision(error: Prisma.PrismaClientKnownRequestError) {
  const target = error.meta?.target
  return (
    error.code === 'P2002' &&
    Array.isArray(target) &&
    target.includes('guestTokenHash')
  )
}

export async function clearCartDelivery(
  tx: Prisma.TransactionClient,
  orderId: string,
) {
  const removed = await tx.orderDelivery.deleteMany({ where: { orderId } })
  if (removed.count) {
    await tx.order.update({
      where: { id: orderId },
      data: { shippingMethod: null },
    })
  }
}
