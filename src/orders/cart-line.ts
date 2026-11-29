import { BadRequestException, NotFoundException } from '@nestjs/common'
import { OrderStatus, Prisma } from '@prisma/client'
import { GraphQLError } from 'graphql'
import type { SetCartVariantInput } from './cart.model'
import {
  CartProblem,
  cartProblemError,
  getCartOffer,
  loadCartOffers,
} from './cart-offer'
import { clearCartDelivery } from './cart-transaction'
import {
  cartCurrency,
  cartInclude,
  type CartOwner,
  findPendingCart,
} from './pending-cart'

export const maximumCartQuantity = 2147483647

export async function setCartVariant(
  tx: Prisma.TransactionClient,
  owner: CartOwner,
  {
    mode,
    variantId,
    quantity,
    increment,
    currencyCode,
    expectedUnitPrice,
  }: SetCartVariantInput,
  channelId?: string,
) {
  const currency = currencyCode
  if (
    !currency.trim() ||
    !Number.isInteger(quantity) ||
    quantity < 0 ||
    (increment && quantity === 0)
  ) {
    throw new BadRequestException(
      'Enter a currency code and a valid cart quantity',
    )
  }

  let cart = await findPendingCart(tx, owner, mode)
  const line = cart?.orderItems.find((item) => item.variantId === variantId)
  if (cart?.orderItems.length && cartCurrency(cart) !== currency) {
    throw new GraphQLError('Use the currency already selected for this cart', {
      extensions: { code: 'CART_CURRENCY_MISMATCH' },
    })
  }
  if (quantity === 0) {
    if (!line || !cart)
      throw new NotFoundException('Variant is not in this cart')
    await tx.orderItem.delete({ where: { id: line.id } })
  } else {
    const nextQuantity = (increment ? (line?.quantity ?? 0) : 0) + quantity
    if (nextQuantity > maximumCartQuantity)
      throw new BadRequestException('Quantity is too large')
    const [offer] = await loadCartOffers(tx, [variantId])
    const { minimumQuantity, price, problem } = getCartOffer(
      offer,
      mode,
      currency,
      nextQuantity,
    )
    if (problem) throw cartProblemError(problem, minimumQuantity)
    if (expectedUnitPrice != null && expectedUnitPrice !== price!.toFixed()) {
      throw cartProblemError(CartProblem.PRICE_CHANGED, minimumQuantity)
    }

    if (!cart) {
      cart = await tx.order.create({
        data: {
          ...owner,
          cartMode: mode,
          orderStatus: OrderStatus.PENDING,
          channelId,
        },
        include: cartInclude,
      })
    }

    const terms = {
      quantity: nextQuantity,
      price: price!,
      variantName: offer.name,
      ...(offer.packContents !== null && { packContents: offer.packContents }),
    }
    if (line) {
      await tx.orderItem.update({ where: { id: line.id }, data: terms })
    } else {
      await tx.orderItem.create({
        data: {
          ...terms,
          orderId: cart.id,
          itemId: offer.productId,
          variantId,
          sellingMode: mode,
          currencyCode: currency,
        },
      })
    }
  }

  await clearCartDelivery(tx, cart.id)
  const updated = await tx.order.findUniqueOrThrow({
    where: { id: cart.id },
    include: cartInclude,
  })
  return updated
}
