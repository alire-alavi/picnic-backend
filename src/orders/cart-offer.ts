import { GraphQLError } from 'graphql'
import { Prisma, SellingMode } from '@prisma/client'

export enum CartProblem {
  UNAVAILABLE = 'UNAVAILABLE',
  WHOLESALE_MINIMUM = 'WHOLESALE_MINIMUM',
  OUT_OF_STOCK = 'OUT_OF_STOCK',
  CURRENCY_UNAVAILABLE = 'CURRENCY_UNAVAILABLE',
  PRICE_CHANGED = 'PRICE_CHANGED',
}

const offerInclude = {
  prices: {
    where: { currency: { isActive: true } },
    include: { currency: true },
  },
  sellingMode: { include: { product: { include: { category: true } } } },
} satisfies Prisma.SellableVariantInclude

type Offer = Prisma.SellableVariantGetPayload<{ include: typeof offerInclude }>
type VariantLine = {
  id: string
  variantId: string | null
  currencyCode: string | null
  quantity: number
  price: Prisma.Decimal
}

export function getCartOffer(
  offer: Offer | undefined,
  mode: SellingMode,
  currencyCode: string,
  quantity: number,
) {
  const minimumQuantity =
    mode === SellingMode.WHOLESALE
      ? (offer?.sellingMode.product.category.wholesaleMinimumPacks ?? null)
      : 1
  const price = offer?.prices.find(
    ({ currency }) => currency.code === currencyCode,
  )?.amount
  let problem: CartProblem | null = null
  if (!offer?.isActive || offer.mode !== mode) problem = CartProblem.UNAVAILABLE
  else if (!price) problem = CartProblem.CURRENCY_UNAVAILABLE
  else if (minimumQuantity === null || quantity < minimumQuantity)
    problem = CartProblem.WHOLESALE_MINIMUM
  else if (quantity > offer.stock) problem = CartProblem.OUT_OF_STOCK
  return { minimumQuantity, price, problem }
}

export function loadCartOffers(tx: Prisma.TransactionClient, ids: string[]) {
  return tx.sellableVariant.findMany({
    where: { id: { in: ids } },
    include: offerInclude,
  })
}

export async function getCartIssues(
  tx: Prisma.TransactionClient,
  mode: SellingMode,
  lines: VariantLine[],
) {
  const variantLines = lines.filter(
    (line): line is VariantLine & { variantId: string; currencyCode: string } =>
      typeof line.variantId === 'string' &&
      typeof line.currencyCode === 'string',
  )
  if (!variantLines.length) return []
  const offers = await loadCartOffers(
    tx,
    variantLines.map(({ variantId }) => variantId),
  )
  const byId = new Map(offers.map((offer) => [offer.id, offer]))
  return variantLines.flatMap((line) => {
    const { price, problem, minimumQuantity } = getCartOffer(
      byId.get(line.variantId),
      mode,
      line.currencyCode,
      line.quantity,
    )
    const code =
      problem ??
      (price && !price.equals(line.price) ? CartProblem.PRICE_CHANGED : null)
    return code
      ? [
          {
            lineId: line.id,
            code,
            minimumQuantity,
            currentUnitPrice: price?.toFixed() ?? null,
          },
        ]
      : []
  })
}

export function cartProblemError(
  code: CartProblem,
  minimumQuantity: number | null,
) {
  const messages = {
    [CartProblem.UNAVAILABLE]:
      'This variant is unavailable in this selling mode',
    [CartProblem.WHOLESALE_MINIMUM]:
      minimumQuantity === null
        ? 'The category wholesale minimum is not configured'
        : `Order at least ${minimumQuantity} packs of this variant`,
    [CartProblem.OUT_OF_STOCK]: 'The requested quantity is no longer available',
    [CartProblem.CURRENCY_UNAVAILABLE]:
      'This variant has no price in the selected currency',
    [CartProblem.PRICE_CHANGED]:
      'Review the updated price in your cart before checkout',
  }
  return new GraphQLError(messages[code], {
    extensions: { code, minimumQuantity },
  })
}

export async function assertCurrentCart(
  tx: Prisma.TransactionClient,
  mode: SellingMode,
  lines: VariantLine[],
) {
  const [issue] = await getCartIssues(tx, mode, lines)
  if (issue) throw cartProblemError(issue.code, issue.minimumQuantity)
}
