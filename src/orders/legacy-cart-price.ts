import { BadRequestException } from '@nestjs/common'
import { Prisma } from '@prisma/client'

export const legacyCartProduct = {
  id: true,
  price: true,
  productPrices: {
    select: {
      amount: true,
      currency: { select: { code: true, isActive: true } },
    },
  },
} satisfies Prisma.ProductSelect

export function getLegacyCartPrice(
  product: Prisma.ProductGetPayload<{ select: typeof legacyCartProduct }>,
) {
  if (!product.productPrices.length) return product.price

  const price = product.productPrices.find(
    ({ currency }) => currency.code === 'IRT' && currency.isActive,
  )
  if (!price) throw new BadRequestException('This product has no active toman price')

  return price.amount
}
