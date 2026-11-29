import { Prisma } from '@prisma/client'

// The legacy storefront denominations are toman. Historic order lines without
// an explicit currency are unchanged and do not have a recorded currency.
export const LEGACY_CART_CURRENCY = 'IRT'

export function getOrderCurrencyCode(
  items: { currencyCode: string | null }[],
  legacyCurrency: string | null,
): string | null {
  const currency = items[0]?.currencyCode ?? legacyCurrency
  return items.every(
    (item) => (item.currencyCode ?? legacyCurrency) === currency,
  )
    ? currency
    : null
}

// Preserve the database’s 65-digit precision plus room for quantities and sums.
const OrderAmount = Prisma.Decimal.clone({ precision: 80 })

type PricedItem = { price: Prisma.Decimal; quantity: number }

export function getItemTotal(item: PricedItem) {
  return new OrderAmount(item.price).mul(item.quantity)
}

export function getItemsSubtotal(items: PricedItem[]) {
  return items.reduce(
    (amount, item) => amount.plus(getItemTotal(item)),
    new OrderAmount(0),
  )
}
