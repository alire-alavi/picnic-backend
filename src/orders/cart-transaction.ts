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
        error.code !== 'P2034'
      ) {
        throw error
      }
    }
  }
  throw new ConflictException('The cart is busy. Try the change again.')
}
