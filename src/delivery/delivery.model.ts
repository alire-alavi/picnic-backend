import {
  Field,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql'
import { DeliveryMethod } from '@prisma/client'

registerEnumType(DeliveryMethod, { name: 'DeliveryMethod' })

export enum DeliveryCharge {
  PAY_CARRIER = 'PAY_CARRIER',
  FREE = 'FREE',
  ADD_TO_ORDER = 'ADD_TO_ORDER',
}
registerEnumType(DeliveryCharge, { name: 'DeliveryCharge' })

@ObjectType()
export class DeliveryOption {
  @Field(() => DeliveryMethod)
  method: DeliveryMethod

  @Field(() => DeliveryCharge)
  charge: DeliveryCharge

  @Field(() => String, { nullable: true })
  amount: string | null

  @Field(() => Int, { nullable: true })
  minimumDays: number | null

  @Field(() => Int, { nullable: true })
  maximumDays: number | null

  @Field(() => String, { nullable: true })
  pickupAddress: string | null
}

@ObjectType()
export class DeliveryMarket {
  @Field()
  countryCode: string

  @Field()
  city: string

  @Field()
  currencyCode: string

  @Field(() => [DeliveryOption])
  options: DeliveryOption[]
}

@InputType()
export class DeliveryDestinationInput {
  @Field()
  country: string

  @Field()
  city: string
}

@InputType()
export class SetOrderDeliveryInput {
  @Field(() => ID)
  orderId: string

  @Field(() => ID, { nullable: true })
  addressId?: string

  @Field()
  currencyCode: string

  @Field(() => DeliveryMethod)
  method: DeliveryMethod
}

@ObjectType()
export class SavedOrderDelivery {
  @Field(() => ID)
  orderId: string

  @Field(() => ID, { nullable: true })
  addressId: string | null

  @Field(() => Boolean)
  addressMatches: boolean

  @Field(() => DeliveryMethod)
  method: DeliveryMethod

  @Field()
  currencyCode: string

  @Field(() => String, { nullable: true })
  shippingAmount: string | null

  @Field()
  subtotal: string

  @Field()
  total: string

  @Field(() => Int, { nullable: true })
  minimumDays: number | null

  @Field(() => Int, { nullable: true })
  maximumDays: number | null

  @Field()
  destination: string
}
