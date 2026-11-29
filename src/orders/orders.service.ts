import { getLegacyCartPrice, legacyCartProduct } from './legacy-cart-price'
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import {
  OrderStatus,
  ShippingMethod,
  Prisma,
  SellingMode,
} from '@prisma/client'
import { assertCurrentCart } from './cart-offer'
import { findPendingCart } from './pending-cart'
import { maximumCartQuantity, setCartVariant } from './cart-line'
import { matchesAddressSnapshot } from '../delivery/delivery-address'
import {
  getItemsSubtotal,
  getOrderCurrencyCode,
  LEGACY_CART_CURRENCY,
} from './order-amounts'
import { clearCartDelivery, runCartTransaction } from './cart-transaction'

@Injectable()
export class OrdersService {
  constructor(private readonly prismaService: PrismaService) {}

  async findOrders(userId: string, status?: OrderStatus) {
    const where: Prisma.OrderWhereInput = { userId }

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
    transaction?: Prisma.TransactionClient,
  ) {
    if (!Number.isInteger(quantity) || quantity === 0) {
      throw new BadRequestException('Enter a nonzero whole quantity')
    }

    const add = async (tx: Prisma.TransactionClient) => {
      const product = await tx.product.findUnique({
        where: { id: productId },
        select: {
          ...legacyCartProduct,
          sellingModes: {
            select: {
              mode: true,
              variants: { take: 2, select: { id: true } },
            },
          },
        },
      })
      if (!product) throw new NotFoundException('Product not found')

      let cart = await findPendingCart(tx, { userId }, SellingMode.RETAIL)
      const existingItem = cart?.orderItems.find(
        (item) => item.itemId === productId && item.variantId === null,
      )
      if (product.sellingModes.length && (!existingItem || quantity > 0)) {
        const variants = product.sellingModes.find(
          ({ mode }) => mode === SellingMode.RETAIL,
        )?.variants
        if (variants?.length !== 1 || existingItem) {
          throw new BadRequestException(
            'Select the exact retail variant to add it to the cart',
          )
        }
        const [variant] = variants
        const line = cart?.orderItems.find(
          ({ variantId }) => variantId === variant.id,
        )
        const nextQuantity = (line?.quantity ?? 0) + quantity
        if (nextQuantity < 1) {
          throw new BadRequestException(
            'The resulting cart quantity must be a positive whole number',
          )
        }
        const updated = await setCartVariant(
          tx,
          { userId },
          {
            mode: SellingMode.RETAIL,
            variantId: variant.id,
            quantity: nextQuantity,
            increment: false,
            currencyCode: line?.currencyCode ?? LEGACY_CART_CURRENCY,
          },
          channelId,
        )
        return this.findCartOrder(tx, updated.id)
      }
      const nextQuantity = (existingItem?.quantity ?? 0) + quantity
      if (nextQuantity < 1 || nextQuantity > maximumCartQuantity) {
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

      const price = existingItem?.price ?? getLegacyCartPrice(product)

      if (!cart) {
        cart = await tx.order.create({
          data: { userId, orderStatus: OrderStatus.PENDING, channelId },
          include: {
            orderItems: { include: { item: { include: { thumbnail: true } } } },
          },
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
            price,
          },
        })
      }

      await clearCartDelivery(tx, cart.id)
      return this.findCartOrder(tx, cart.id)
    }
    return transaction
      ? add(transaction)
      : runCartTransaction(this.prismaService, add)
  }

  /**
   * Remove an item from the current user's PENDING cart
   */
  async removeItemFromCart(
    userId: string,
    productId: string,
    transaction?: Prisma.TransactionClient,
  ) {
    const remove = async (tx: Prisma.TransactionClient) => {
      const cart = await findPendingCart(tx, { userId }, SellingMode.RETAIL)
      if (!cart) throw new NotFoundException('No active cart found')

      const matchingLines = cart.orderItems.filter(
        ({ itemId }) => itemId === productId,
      )
      const existingItem =
        matchingLines.find(({ variantId }) => variantId === null) ??
        (matchingLines.length === 1 ? matchingLines[0] : undefined)
      if (!existingItem) {
        throw new NotFoundException(
          'Select the exact line to remove from the cart',
        )
      }

      await tx.orderItem.delete({ where: { id: existingItem.id } })
      await clearCartDelivery(tx, cart.id)
      return this.findCartOrder(tx, cart.id)
    }
    return transaction
      ? remove(transaction)
      : runCartTransaction(this.prismaService, remove)
  }

  private findCartOrder(tx: Prisma.TransactionClient, id: string) {
    return tx.order.findUniqueOrThrow({
      where: { id },
      include: {
        user: true,
        channel: true,
        orderItems: { include: { item: true } },
      },
    })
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
        order.orderStatus !== OrderStatus.PENDING ||
        (data.orderStatus &&
          data.orderStatus !== OrderStatus.PENDING &&
          data.orderStatus !== OrderStatus.SUBMITTED &&
          data.orderStatus !== OrderStatus.CANCELLED)
      ) {
        throw new BadRequestException(
          'This order change is unavailable to buyers',
        )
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
      if (data.orderStatus === OrderStatus.SUBMITTED) {
        await assertCurrentCart(tx, order.cartMode, order.orderItems)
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
