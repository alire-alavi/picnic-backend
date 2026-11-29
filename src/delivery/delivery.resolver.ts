import { UseGuards } from '@nestjs/common'
import { Args, Context, ID, Mutation, Query, Resolver } from '@nestjs/graphql'
import { Request } from 'express'
import { GqlAuthGuard } from '../auth'
import {
  DeliveryDestinationInput,
  DeliveryMarket,
  SavedOrderDelivery,
  SetOrderDeliveryInput,
} from './delivery.model'
import { DeliveryService } from './delivery.service'
import { getDeliveryMarket, quoteDelivery } from './market'

type BuyerRequest = Request & { user: { userId: string } }

@Resolver()
export class DeliveryResolver {
  constructor(private readonly delivery: DeliveryService) {}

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
  @UseGuards(GqlAuthGuard)
  orderDelivery(
    @Context('req') req: BuyerRequest,
    @Args('orderId', { type: () => ID }) orderId: string,
  ) {
    return this.delivery.getSelection(req.user.userId, orderId)
  }

  @Mutation(() => SavedOrderDelivery)
  @UseGuards(GqlAuthGuard)
  setOrderDelivery(
    @Context('req') req: BuyerRequest,
    @Args('input') input: SetOrderDeliveryInput,
  ) {
    return this.delivery.saveSelection(req.user.userId, input)
  }
}
