import { OrderStatus, Prisma, SellingMode } from '@prisma/client'
import { getOrderCurrencyCode, LEGACY_CART_CURRENCY } from './order-amounts'

export type CartOwner = { userId: string } | { guestTokenHash: string }
export const cartInclude = {
  orderItems: {
    orderBy: { id: 'asc' },
    include: { item: { include: { thumbnail: true } } },
  },
} satisfies Prisma.OrderInclude

export type CartOrder = Prisma.OrderGetPayload<{ include: typeof cartInclude }>

export function findPendingCart(
  db: Prisma.TransactionClient,
  owner: CartOwner,
  mode: SellingMode,
) {
  return db.order.findFirst({
    where: { ...owner, cartMode: mode, orderStatus: OrderStatus.PENDING },
    include: cartInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
}

export function cartCurrency(cart: CartOrder) {
  return getOrderCurrencyCode(cart.orderItems, LEGACY_CART_CURRENCY)
}
