import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common'
import { Prisma, SellingMode } from '@prisma/client'
import { createHash } from 'node:crypto'
import { GraphQLError } from 'graphql'
import { PrismaService } from '../prisma/prisma.service'
import {
  cartProblemError,
  getCartIssues,
  getCartOffer,
  loadCartOffers,
} from './cart-offer'
import {
  GuestCartChoice,
  ResolveGuestCartInput,
  SetCartVariantInput,
} from './cart.model'
import { clearCartDelivery, runCartTransaction } from './cart-transaction'
import {
  cartCurrency,
  cartInclude,
  type CartOrder,
  type CartOwner,
  findPendingCart,
} from './pending-cart'
import { getItemsSubtotal } from './order-amounts'
import { maximumCartQuantity, setCartVariant } from './cart-line'

function guestOwner(token: string): CartOwner {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new BadRequestException('Use a 32-byte base64url guest cart token')
  }
  return { guestTokenHash: createHash('sha256').update(token).digest('hex') }
}

async function cartView(tx: Prisma.TransactionClient, cart: CartOrder | null) {
  if (!cart) return null
  return {
    id: cart.id,
    mode: cart.cartMode,
    currencyCode: cart.orderItems.length ? cartCurrency(cart) : null,
    itemsSubtotal: getItemsSubtotal(cart.orderItems).toFixed(),
    orderItems: cart.orderItems,
    issues: await getCartIssues(tx, cart.cartMode, cart.orderItems),
  }
}

@Injectable()
export class ShoppingCartService {
  constructor(private readonly prisma: PrismaService) {}

  async get(mode: SellingMode, userId?: string, guestToken?: string) {
    const owner =
      guestToken != null ? guestOwner(guestToken) : userId ? { userId } : null
    if (!owner) return null
    return cartView(
      this.prisma,
      await findPendingCart(this.prisma, owner, mode),
    )
  }

  set(
    input: SetCartVariantInput,
    userId?: string,
    tx?: Prisma.TransactionClient,
  ) {
    const owner =
      input.guestToken != null
        ? guestOwner(input.guestToken)
        : userId
          ? { userId }
          : null
    if (!owner) {
      throw new BadRequestException('Sign in or supply a guest cart token')
    }
    const apply = async (db: Prisma.TransactionClient) => {
      const updated = await setCartVariant(db, owner, input)
      return (await cartView(db, updated))!
    }
    return tx ? apply(tx) : runCartTransaction(this.prisma, apply)
  }

  resolveGuest(
    userId: string,
    { mode, guestToken, choice }: ResolveGuestCartInput,
  ) {
    const owner = guestOwner(guestToken)
    return runCartTransaction(this.prisma, async (tx) => {
      const guest = await findPendingCart(tx, owner, mode)
      const account = await findPendingCart(tx, { userId }, mode)
      if (!guest) return cartView(tx, account)

      if (!account) {
        if (choice === GuestCartChoice.KEEP_ACCOUNT) {
          throw new ConflictException(
            'The account cart has changed. Review the current carts.',
          )
        }
        const claimed = await tx.order.update({
          where: { id: guest.id },
          data: { userId, guestTokenHash: null },
          include: cartInclude,
        })
        return cartView(tx, claimed)
      }

      if (guest.orderItems.length && account.orderItems.length && !choice) {
        throw new ConflictException(
          'Choose which cart to use or merge the carts',
        )
      }
      if (guest.orderItems.length && choice !== GuestCartChoice.KEEP_ACCOUNT) {
        if (choice === GuestCartChoice.MERGE && account.orderItems.length) {
          await this.mergeLines(tx, account, guest)
        } else {
          await tx.orderItem.deleteMany({ where: { orderId: account.id } })
        }
        await tx.orderItem.updateMany({
          where: { orderId: guest.id },
          data: { orderId: account.id },
        })
        await clearCartDelivery(tx, account.id)
      }
      await tx.orderItem.deleteMany({ where: { orderId: guest.id } })
      await tx.order.delete({ where: { id: guest.id } })

      const updated = await tx.order.findUniqueOrThrow({
        where: { id: account.id },
        include: cartInclude,
      })
      return cartView(tx, updated)
    })
  }

  private async mergeLines(
    tx: Prisma.TransactionClient,
    account: CartOrder,
    guest: CartOrder,
  ) {
    const currency = cartCurrency(account)
    if (!currency || currency !== cartCurrency(guest)) {
      throw new GraphQLError(
        'Carts with different currencies cannot be merged',
        {
          extensions: { code: 'CART_CURRENCY_MISMATCH' },
        },
      )
    }
    const guestVariants = new Map(
      guest.orderItems.map((line) => [line.variantId, line]),
    )
    const overlaps = account.orderItems.flatMap((line) => {
      const incoming = line.variantId
        ? guestVariants.get(line.variantId)
        : undefined
      return incoming ? [{ line, incoming }] : []
    })
    if (!overlaps.length) return

    const offers = await loadCartOffers(
      tx,
      overlaps.map(({ incoming }) => incoming.variantId!),
    )
    const byId = new Map(offers.map((offer) => [offer.id, offer]))
    for (const { line, incoming } of overlaps) {
      const quantity = line.quantity + incoming.quantity
      if (quantity > maximumCartQuantity)
        throw new BadRequestException('Quantity is too large')
      const { problem, minimumQuantity } = getCartOffer(
        byId.get(incoming.variantId!),
        account.cartMode,
        currency,
        quantity,
      )
      if (problem) throw cartProblemError(problem, minimumQuantity)
      await tx.orderItem.update({ where: { id: line.id }, data: { quantity } })
      await tx.orderItem.delete({ where: { id: incoming.id } })
    }
  }
}
