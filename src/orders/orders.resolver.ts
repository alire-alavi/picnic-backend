import {
  Args,
  Context,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql'
import { UseGuards } from '@nestjs/common'
import { OrdersService } from './orders.service'
import { Order, OrderItem, OrderStatus } from './models/order.model'
import { GqlAuthGuard } from '../auth'
import { OrderStatus as PrismaOrderStatus, Prisma } from '@prisma/client'
import { AddItemToCartInput } from './dto/add-to-cart.input'
import { RemoveItemFromCartInput } from './dto/remove-from-cart.input'
import { UpdateOrderInput } from './dto/update-order.input'

import {
  getItemTotal,
  getItemsSubtotal,
  getOrderCurrencyCode,
  LEGACY_CART_CURRENCY,
} from './order-amounts'

type OrderAmounts = {
  orderStatus: PrismaOrderStatus
  orderItems: {
    price: Prisma.Decimal
    quantity: number
    currencyCode: string | null
  }[]
  delivery?: { currencyCode: string } | null
}

@Resolver(() => Order)
export class OrdersResolver {
  constructor(private readonly orderSerivce: OrdersService) {}

  @ResolveField()
  currencyCode(@Parent() order: OrderAmounts) {
    const legacyCurrency =
      order.orderStatus === PrismaOrderStatus.PENDING
        ? LEGACY_CART_CURRENCY
        : null
    return (
      order.delivery?.currencyCode ??
      getOrderCurrencyCode(order.orderItems, legacyCurrency)
    )
  }

  @ResolveField()
  itemsSubtotal(@Parent() order: OrderAmounts) {
    return getItemsSubtotal(order.orderItems).toFixed()
  }

  @Query(() => [Order])
  @UseGuards(GqlAuthGuard)
  async orders(
    @Context() context: any,
    @Args('status', { type: () => OrderStatus, nullable: true })
    status?: PrismaOrderStatus,
  ): Promise<Order[]> {
    const userId = context.req.user.userId
    const response = await this.orderSerivce.findOrders(userId, status)
    return response as any
  }

  @Mutation(() => Order)
  @UseGuards(GqlAuthGuard)
  async addItemToCart(
    @Context() context: any,
    @Args('input') input: AddItemToCartInput,
  ): Promise<Order> {
    const userId = context.req.user.userId
    const response = await this.orderSerivce.addItemToCart(
      userId,
      input.productId,
      input.quantity,
      input.channelId,
    )
    return response as any
  }

  @Mutation(() => Order)
  @UseGuards(GqlAuthGuard)
  async removeItemFromCart(
    @Context() context: any,
    @Args('input') input: RemoveItemFromCartInput,
  ): Promise<Order> {
    const userId = context.req.user.userId
    const response = await this.orderSerivce.removeItemFromCart(
      userId,
      input.productId,
    )
    return response as any
  }

  @Mutation(() => Order)
  @UseGuards(GqlAuthGuard)
  async updateOrder(
    @Context() context: any,
    @Args('input') input: UpdateOrderInput,
  ): Promise<Order> {
    const userId = context.req.user.userId
    const response = await this.orderSerivce.updateOrder(
      userId,
      input.orderId,
      {
        orderStatus: input.orderStatus,
        shippingMethod: input.shippingMethod,
        channelId: input.channelId,
      },
    )
    return response as any
  }
}

@Resolver(() => OrderItem)
export class OrderItemsResolver {
  @ResolveField()
  lineTotal(@Parent() item: { price: Prisma.Decimal; quantity: number }) {
    return getItemTotal(item).toFixed()
  }
}
