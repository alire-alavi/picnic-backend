import { UseGuards } from '@nestjs/common'
import { Args, Context, ID, Mutation, Query, Resolver } from '@nestjs/graphql'
import { ProcurementAction, ProcurementScope } from '@prisma/client'
import {
  type BuyerContext,
  getBuyerActor,
  ProcurementGuard,
  ProcurementPermission,
} from '../procurement/procurement.guard'
import { ProcurementService } from '../procurement/procurement.service'
import {
  DeliveryDestinationInput,
  DeliveryMarket,
  SavedOrderDelivery,
  SetOrderDeliveryInput,
} from './delivery.model'
import { DeliveryService } from './delivery.service'
import { getDeliveryMarket, quoteDelivery } from './market'

@Resolver()
export class DeliveryResolver {
  constructor(
    private readonly delivery: DeliveryService,
    private readonly procurement: ProcurementService,
  ) {}

  @Query(() => DeliveryMarket)
  deliveryMarket() {
    return getDeliveryMarket()
  }

  @Query(() => DeliveryMarket)
  deliveryQuote(
    @Args('destination') destination: DeliveryDestinationInput,
    @Args('currencyCode') currencyCode: string,
  ) {
    return quoteDelivery(destination, currencyCode)
  }

  @Query(() => SavedOrderDelivery, { nullable: true })
  @UseGuards(ProcurementGuard)
  @ProcurementPermission(ProcurementScope.CHECKOUT_DELIVERY)
  orderDelivery(
    @Context() { req }: BuyerContext,
    @Args('orderId', { type: () => ID }) orderId: string,
  ) {
    return this.delivery.getSelection(getBuyerActor(req).userId, orderId)
  }

  @Mutation(() => SavedOrderDelivery)
  @UseGuards(ProcurementGuard)
  @ProcurementPermission(ProcurementScope.CHECKOUT_DELIVERY)
  setOrderDelivery(
    @Context() { req }: BuyerContext,
    @Args('input') input: SetOrderDeliveryInput,
  ) {
    const { userId, toolId } = getBuyerActor(req)
    if (!toolId) return this.delivery.saveSelection(userId, input)

    return this.procurement.recordOrderChange(
      userId,
      toolId,
      ProcurementScope.CHECKOUT_DELIVERY,
      ProcurementAction.SET_ORDER_DELIVERY,
      async (tx) => {
        const value = await this.delivery.saveSelectionInTransaction(
          tx,
          userId,
          input,
        )
        return { orderId: value.orderId, value }
      },
    )
  }
}
