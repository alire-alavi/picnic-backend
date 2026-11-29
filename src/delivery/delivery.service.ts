import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  OrderDelivery,
  OrderStatus,
  Prisma,
  ShippingMethod,
} from '@prisma/client'
import {
  getItemsSubtotal,
  getOrderCurrencyCode,
  LEGACY_CART_CURRENCY,
} from '../orders/order-amounts'
import { assertCurrentCart } from '../orders/cart-offer'
import { runCartTransaction } from '../orders/cart-transaction'
import { PrismaService } from '../prisma/prisma.service'
import {
  formatShippingAddress,
  matchesAddressSnapshot,
  shippingAddressWhere,
} from './delivery-address'
import { SetOrderDeliveryInput, SavedOrderDelivery } from './delivery.model'
import { quoteDelivery } from './market'

const legacyShippingMethods = {
  SNAPP: ShippingMethod.EXPRESS,
  PICKUP: ShippingMethod.PICKUP,
  IRAN_POST: ShippingMethod.STANDARD,
} as const

function serialize(
  row: OrderDelivery,
  addressMatches: boolean,
): SavedOrderDelivery {
  return {
    ...row,
    addressMatches,
    shippingAmount: row.shippingAmount?.toFixed() ?? null,
    subtotal: row.subtotal.toFixed(),
    total: row.total.toFixed(),
  }
}

@Injectable()
export class DeliveryService {
  constructor(private readonly prisma: PrismaService) {}

  async getSelection(userId: string, orderId: string) {
    const row = await this.prisma.orderDelivery.findUnique({
      where: { orderId, order: { userId } },
    })
    if (!row) return null
    return serialize(
      row,
      await matchesAddressSnapshot(this.prisma, userId, row),
    )
  }

  saveSelection(userId: string, input: SetOrderDeliveryInput) {
    return runCartTransaction(this.prisma, (tx) =>
      this.saveSelectionInTransaction(tx, userId, input),
    )
  }

  async saveSelectionInTransaction(
    tx: Prisma.TransactionClient,
    userId: string,
    { orderId, addressId, currencyCode, method }: SetOrderDeliveryInput,
  ) {
    const where = { id: orderId, userId, orderStatus: OrderStatus.PENDING }
    const order = await tx.order.findUnique({
      where,
      select: {
        cartMode: true,
        orderItems: true,
      },
    })
    if (!order) throw new NotFoundException('Pending cart not found')
    if (!order.orderItems.length) {
      throw new BadRequestException('The cart is empty')
    }
    if (order.orderItems.some((item) => item.quantity < 1)) {
      throw new BadRequestException('Use positive quantities in the cart')
    }
    await assertCurrentCart(tx, order.cartMode, order.orderItems)
    const cartCurrency = getOrderCurrencyCode(
      order.orderItems,
      LEGACY_CART_CURRENCY,
    )
    if (cartCurrency !== currencyCode.trim().toUpperCase()) {
      throw new BadRequestException('Use the currency of the items in the cart')
    }

    const address = addressId
      ? await tx.address.findUnique({
          where: shippingAddressWhere(addressId, userId),
        })
      : null
    if (!address && (method !== 'PICKUP' || addressId)) {
      throw new BadRequestException(
        'Choose a shipping address from your account',
      )
    }

    const quote = quoteDelivery(address, cartCurrency)
    const option = quote.options.find((entry) => entry.method === method)
    const destination =
      method === 'PICKUP'
        ? option?.pickupAddress
        : address && formatShippingAddress(address)
    if (!option || !destination)
      throw new BadRequestException(
        'Delivery method is unavailable for this destination',
      )
    const subtotal = getItemsSubtotal(order.orderItems)
    const shippingAmount =
      option.amount === null ? null : new Prisma.Decimal(option.amount)
    const selection = {
      method,
      currencyCode: quote.currencyCode,
      addressId: address?.id ?? null,
      destination,
      subtotal,
      shippingAmount,
      total: subtotal.plus(shippingAmount ?? 0),
      minimumDays: option.minimumDays,
      maximumDays: option.maximumDays,
    }
    const saved = await tx.order.update({
      where,
      data: {
        shippingMethod: legacyShippingMethods[method],
        delivery: { upsert: { create: selection, update: selection } },
      },
      select: { delivery: true },
    })
    return serialize(saved.delivery!, true)
  }
}
