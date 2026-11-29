import {
  Args,
  Context,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql'
import { ForbiddenException, UseGuards } from '@nestjs/common'
import { OrdersService } from './orders.service'
import { Order, OrderItem, OrderStatus } from './models/order.model'
import { GqlAuthGuard } from '../auth'
import {
  OrderStatus as PrismaOrderStatus,
  Prisma,
  ProcurementAction,
  ProcurementScope,
} from '@prisma/client'
import {
  BuyerContext,
  getBuyerActor,
  ProcurementGuard,
  ProcurementPermission,
} from '../procurement/procurement.guard'
import { ProcurementService } from '../procurement/procurement.service'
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

function omitBuyerContact<
  T extends {
    user: { id: string; role: string; createdAt: Date; updatedAt: Date } | null
  },
>(order: T) {
  const { id, role, createdAt, updatedAt } = order.user!
  return {
    ...order,
    user: { id, role, createdAt, updatedAt, orders: [], addresses: [] },
  }
}

@Resolver(() => Order)
export class OrdersResolver {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly procurement: ProcurementService,
  ) {}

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
  @UseGuards(ProcurementGuard)
  @ProcurementPermission(ProcurementScope.CART_READ)
  async orders(
    @Context('req') req: BuyerContext['req'],
    @Args('status', { type: () => OrderStatus, nullable: true })
    status?: PrismaOrderStatus,
  ) {
    const { userId, toolId } = getBuyerActor(req)
    if (toolId && status && status !== PrismaOrderStatus.PENDING) {
      throw new ForbiddenException(
        'This procurement tool can read pending carts only',
      )
    }
    const orders = await this.ordersService.findOrders(
      userId,
      toolId ? PrismaOrderStatus.PENDING : status,
    )
    return toolId ? orders.map(omitBuyerContact) : orders
  }

  @Mutation(() => Order)
  @UseGuards(ProcurementGuard)
  @ProcurementPermission(ProcurementScope.CART_WRITE)
  async addItemToCart(
    @Context('req') req: BuyerContext['req'],
    @Args('input') { productId, quantity, channelId }: AddItemToCartInput,
  ) {
    const { userId, toolId } = getBuyerActor(req)
    if (!toolId) {
      return this.ordersService.addItemToCart(
        userId,
        productId,
        quantity,
        channelId,
      )
    }
    const order = await this.procurement.recordOrderChange(
      userId,
      toolId,
      ProcurementScope.CART_WRITE,
      ProcurementAction.ADD_CART_ITEM,
      async (tx) => {
        const value = await this.ordersService.addItemToCart(
          userId,
          productId,
          quantity,
          channelId,
          tx,
        )
        return { orderId: value.id, value }
      },
    )
    return omitBuyerContact(order)
  }

  @Mutation(() => Order)
  @UseGuards(ProcurementGuard)
  @ProcurementPermission(ProcurementScope.CART_WRITE)
  async removeItemFromCart(
    @Context('req') req: BuyerContext['req'],
    @Args('input') { productId }: RemoveItemFromCartInput,
  ) {
    const { userId, toolId } = getBuyerActor(req)
    if (!toolId) {
      return this.ordersService.removeItemFromCart(userId, productId)
    }
    const order = await this.procurement.recordOrderChange(
      userId,
      toolId,
      ProcurementScope.CART_WRITE,
      ProcurementAction.REMOVE_CART_ITEM,
      async (tx) => {
        const value = await this.ordersService.removeItemFromCart(
          userId,
          productId,
          tx,
        )
        return { orderId: value.id, value }
      },
    )
    return omitBuyerContact(order)
  }

  @Mutation(() => Order)
  @UseGuards(GqlAuthGuard)
  async updateOrder(
    @Context('req') req: BuyerContext['req'],
    @Args('input') input: UpdateOrderInput,
  ) {
    const { userId } = req.user
    const response = await this.ordersService.updateOrder(
      userId,
      input.orderId,
      {
        orderStatus: input.orderStatus,
        shippingMethod: input.shippingMethod,
        channelId: input.channelId,
      },
    )
    return response
  }
}

@Resolver(() => OrderItem)
export class OrderItemsResolver {
  @ResolveField()
  unitPrice(@Parent() item: { price: Prisma.Decimal }) {
    return item.price.toFixed()
  }

  @ResolveField()
  lineTotal(@Parent() item: { price: Prisma.Decimal; quantity: number }) {
    return getItemTotal(item).toFixed()
  }
}
