import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { OrderStatus, ShippingMethod, Prisma } from '@prisma/client'
import { matchesAddressSnapshot } from '../delivery/delivery-address'
import {
  getItemsSubtotal,
  getOrderCurrencyCode,
  LEGACY_CART_CURRENCY,
} from './order-amounts'
import { runCartTransaction } from './cart-transaction'

@Injectable()
export class OrdersService {
  constructor(private readonly prismaService: PrismaService) {}

  async findOrders(userId?: string, status?: OrderStatus) {
    const where: Prisma.OrderWhereInput = {}

    if (userId) {
      where.userId = userId
    }

    if (status !== undefined) {
      where.orderStatus = status
    }

    const res = await this.prismaService.order.findMany({
      where,
      include: {
        delivery: { select: { currencyCode: true } },
        user: true,
        channel: true,
        orderItems: {
          include: {
            item: {
              include: {
                thumbnail: true,
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    })
    return res
  }

  async findOne(id: string) {
    await this.prismaService.order.findUnique({
      where: { id },
      include: {
        channel: true,
      },
    })
  }

  async createOrder(userId: string, channelId?: string) {
    const qry = await this.prismaService.order.create({
      data: { userId, channelId },
      select: {
        id: true,
        userId: true,
        orderStatus: true,
        channelId: true,
      },
    })
    return qry
  }

  // TODO: impl guards for these queries
  async addItemToOrder(
    orderId: string,
    productId: string,
    price: number,
    quantity: number = 1,
  ) {
    const qryRes = this.prismaService.orderItem.create({
      data: { orderId, itemId: productId, quantity, price },
      select: {
        orderId: true,
        item: true,
        quantity: true,
        price: true,
      },
    })
    return qryRes
  }

  /**
   * Add an item to the current user's PENDING cart
   * Creates a new PENDING order if one doesn't exist
   */
  async addItemToCart(
    userId: string,
    productId: string,
    quantity: number,
    channelId?: string,
  ) {
    if (!Number.isInteger(quantity) || quantity === 0) {
      throw new BadRequestException('Enter a nonzero whole quantity')
    }

    return runCartTransaction(this.prismaService, async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: productId },
        select: { id: true, price: true },
      })
      if (!product) throw new NotFoundException('Product not found')

      let cart = await tx.order.findFirst({
        where: { userId, orderStatus: OrderStatus.PENDING },
        include: { orderItems: true },
      })
      const existingItem = cart?.orderItems.find(
        (item) => item.itemId === productId,
      )
      const nextQuantity = (existingItem?.quantity ?? 0) + quantity
      if (nextQuantity < 1 || nextQuantity > 2147483647) {
        throw new BadRequestException(
          'The resulting cart quantity must be a positive whole number',
        )
      }
      if (
        !existingItem &&
        cart &&
        getOrderCurrencyCode(cart.orderItems, LEGACY_CART_CURRENCY) !==
          LEGACY_CART_CURRENCY
      ) {
        throw new BadRequestException(
          'This item is unavailable in the currency of the cart',
        )
      }

      if (!cart) {
        cart = await tx.order.create({
          data: { userId, orderStatus: OrderStatus.PENDING, channelId },
          include: { orderItems: true },
        })
      }

      if (existingItem) {
        await tx.orderItem.update({
          where: { id: existingItem.id },
          data: { quantity: nextQuantity },
        })
      } else {
        await tx.orderItem.create({
          data: {
            orderId: cart.id,
            itemId: productId,
            quantity: nextQuantity,
            price: product.price,
          },
        })
      }

      await this.clearDeliverySelection(tx, cart.id)
      return tx.order.findUnique({
        where: { id: cart.id },
        include: {
          user: true,
          channel: true,
          orderItems: { include: { item: true } },
        },
      })
    })
  }

  /**
   * Remove an item from the current user's PENDING cart
   */
  async removeItemFromCart(userId: string, productId: string) {
    return runCartTransaction(this.prismaService, async (tx) => {
      const cart = await tx.order.findFirst({
        where: { userId, orderStatus: OrderStatus.PENDING },
        include: { orderItems: true },
      })
      if (!cart) throw new NotFoundException('No active cart found')

      const existingItem = cart.orderItems.find(
        (item) => item.itemId === productId,
      )
      if (!existingItem) throw new NotFoundException('Item not found in cart')

      await tx.orderItem.delete({ where: { id: existingItem.id } })
      await this.clearDeliverySelection(tx, cart.id)
      return tx.order.findUnique({
        where: { id: cart.id },
        include: {
          user: true,
          channel: true,
          orderItems: { include: { item: true } },
        },
      })
    })
  }

  private async clearDeliverySelection(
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

  /**
   * Update order fields (status, channel, shipping method, etc.)
   */
  async updateOrder(
    userId: string,
    orderId: string,
    data: {
      orderStatus?: OrderStatus
      shippingMethod?: ShippingMethod
      channelId?: string
    },
  ) {
    return runCartTransaction(this.prismaService, async (tx) => {
      const where = { id: orderId, userId }
      const order = await tx.order.findUnique({
        where,
        include: { delivery: true, orderItems: true },
      })
      if (!order) throw new NotFoundException('Order not found')

      if (
        order.orderStatus === OrderStatus.CANCELLED &&
        data.orderStatus &&
        data.orderStatus !== OrderStatus.CANCELLED
      ) {
        throw new BadRequestException('A cancelled order cannot change status')
      }

      if (
        order.delivery &&
        data.shippingMethod !== undefined &&
        data.shippingMethod !== order.shippingMethod
      ) {
        throw new BadRequestException(
          'Use checkout to change the delivery method',
        )
      }
      if (
        order.delivery &&
        order.orderStatus !== OrderStatus.PENDING &&
        data.orderStatus === OrderStatus.PENDING
      ) {
        throw new BadRequestException(
          'An order with saved delivery terms cannot be reopened',
        )
      }
      if (
        order.orderStatus === OrderStatus.PENDING &&
        data.orderStatus &&
        data.orderStatus !== OrderStatus.PENDING &&
        data.orderStatus !== OrderStatus.CANCELLED
      ) {
        const currency = getOrderCurrencyCode(
          order.orderItems,
          LEGACY_CART_CURRENCY,
        )
        const subtotal = getItemsSubtotal(order.orderItems)
        if (
          !order.orderItems.length ||
          !order.delivery ||
          order.delivery.currencyCode !== currency ||
          !order.delivery.subtotal.equals(subtotal) ||
          !(await matchesAddressSnapshot(tx, userId, order.delivery))
        ) {
          throw new BadRequestException(
            'Confirm delivery for the current cart before submitting the order',
          )
        }
      }

      return tx.order.update({
        where,
        data,
        include: {
          delivery: { select: { currencyCode: true } },
          user: true,
          channel: true,
          orderItems: { include: { item: { include: { thumbnail: true } } } },
        },
      })
    })
  }
}
