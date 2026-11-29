import {
  Field,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql'
import { SellingMode } from '@prisma/client'
import { CartProblem } from './cart-offer'
import { OrderItem } from './models/order.model'

export enum GuestCartChoice {
  KEEP_ACCOUNT = 'KEEP_ACCOUNT',
  USE_GUEST = 'USE_GUEST',
  MERGE = 'MERGE',
}

registerEnumType(GuestCartChoice, { name: 'GuestCartChoice' })
registerEnumType(CartProblem, { name: 'CartProblem' })

@ObjectType()
class CartIssue {
  @Field(() => ID)
  lineId: string

  @Field(() => CartProblem)
  code: CartProblem

  @Field(() => Int, { nullable: true })
  minimumQuantity: number | null

  @Field(() => String, { nullable: true })
  currentUnitPrice: string | null
}

@ObjectType()
export class ShoppingCart {
  @Field(() => ID)
  id: string

  @Field(() => SellingMode)
  mode: SellingMode

  @Field(() => String, { nullable: true })
  currencyCode: string | null

  @Field()
  itemsSubtotal: string

  @Field(() => [OrderItem])
  orderItems: OrderItem[]

  @Field(() => [CartIssue])
  issues: CartIssue[]
}

@InputType()
export class SetCartVariantInput {
  @Field(() => SellingMode)
  mode: SellingMode

  @Field(() => ID)
  variantId: string

  @Field()
  currencyCode: string

  @Field(() => Int, {
    description: 'Set the quantity. Zero removes the variant.',
  })
  quantity: number

  @Field({
    defaultValue: false,
    description: 'Add the quantity to the existing line.',
  })
  increment: boolean

  @Field({
    nullable: true,
    description:
      'Confirm the currently offered unit price as returned by the cart.',
  })
  expectedUnitPrice?: string

  @Field({
    nullable: true,
    description:
      'Guest credential generated from 32 cryptographically random bytes in base64url.',
  })
  guestToken?: string
}

@InputType()
export class ResolveGuestCartInput {
  @Field(() => SellingMode)
  mode: SellingMode

  @Field({ description: 'The guest credential used to create the cart.' })
  guestToken: string

  @Field(() => GuestCartChoice, {
    nullable: true,
    description: 'Required if the account already has items in this mode.',
  })
  choice?: GuestCartChoice
}
