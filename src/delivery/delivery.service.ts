import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  AddressType,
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
import { runCartTransaction } from '../orders/cart-transaction'
import { PrismaService } from '../prisma/prisma.service'
import { SetOrderDeliveryInput, SavedOrderDelivery } from './delivery.model'
import { getDeliveryMarket, quoteDelivery } from './market'

const legacyShippingMethods = {
  SNAPP: ShippingMethod.EXPRESS,
  PICKUP: ShippingMethod.PICKUP,
  IRAN_POST: ShippingMethod.STANDARD,
} as const

function serialize(row: OrderDelivery): SavedOrderDelivery {
  return {
    ...row,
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
    return row ? serialize(row) : null
  }

  saveSelection(userId: string, input: SetOrderDeliveryInput) {
    return runCartTransaction(this.prisma, (tx) =>
      this.saveSelectionForCart(tx, userId, input),
    )
  }

  private async saveSelectionForCart(
    tx: Prisma.TransactionClient,
    userId: string,
    { orderId, addressId, currencyCode, method }: SetOrderDeliveryInput,
  ) {
    const where = { id: orderId, userId, orderStatus: OrderStatus.PENDING }
    const order = await tx.order.findUnique({
      where,
      select: {
        orderItems: {
          select: { currencyCode: true, price: true, quantity: true },
        },
      },
    })
    if (!order) throw new NotFoundException('Pending cart not found')
    if (!order.orderItems.length) {
      throw new BadRequestException('The cart is empty')
    }
    if (order.orderItems.some((item) => item.quantity < 1)) {
      throw new BadRequestException('Use positive quantities in the cart')
    }
    const cartCurrency = getOrderCurrencyCode(
      order.orderItems,
      LEGACY_CART_CURRENCY,
    )
    if (cartCurrency !== currencyCode.trim().toUpperCase()) {
      throw new BadRequestException('Use the currency of the items in the cart')
    }

    const address =
      addressId && method !== 'PICKUP'
        ? await tx.address.findUnique({
            where: { id: addressId, userId, type: AddressType.SHIPPING },
          })
        : null
    if (method !== 'PICKUP' && !address) {
      throw new BadRequestException(
        'Choose a shipping address from your account',
      )
    }

    const market = getDeliveryMarket()
    const quote = quoteDelivery(
      address ?? { city: market.city, country: market.countryCode },
      cartCurrency,
    )
    const option = quote.options.find((entry) => entry.method === method)
    if (!option)
      throw new BadRequestException(
        'Delivery method is unavailable for this destination',
      )
    const subtotal = getItemsSubtotal(order.orderItems)
    const shippingAmount =
      option.amount === null ? null : new Prisma.Decimal(option.amount)
    const destination = address
      ? [
          address.country,
          address.state,
          address.city,
          address.street,
          address.zipCode,
        ].join('، ')
      : option.pickupAddress!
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
    return serialize(saved.delivery!)
  }
}
