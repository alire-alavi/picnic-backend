import { AbstractModel } from '@picnic/utils'
import { Field, ID, ObjectType, registerEnumType } from '@nestjs/graphql'
import { User } from '../../users/models/user.model'
import { Product } from '../../products/models/product.model'
import { Channel } from '../../channels/models/channel.model'
import {
  OrderStatus as PrismaOrderStatus,
  ShippingMethod as PrismaShippingMethod,
  SellingMode,
} from '@prisma/client'

// Re-export Prisma's OrderStatus enum for GraphQL
export const OrderStatus = PrismaOrderStatus

registerEnumType(OrderStatus, {
  name: 'OrderStatus',
})

// Re-export Prisma's ShippingMethod enum for GraphQL
export const ShippingMethod = PrismaShippingMethod

registerEnumType(ShippingMethod, {
  name: 'ShippingMethod',
})

@ObjectType()
export class OrderItem extends AbstractModel {
  @Field(() => Product)
  item: Product

  @Field()
  quantity: number

  @Field()
  price: number

  @Field()
  lineTotal: string

  @Field()
  unitPrice: string

  @Field(() => ID, { nullable: true })
  variantId: string | null

  @Field(() => String, { nullable: true })
  variantName: string | null

  @Field(() => String, { nullable: true })
  currencyCode: string | null
}

@ObjectType()
export class Order extends AbstractModel {
  @Field(() => User)
  user: User

  @Field(() => SellingMode)
  cartMode: SellingMode

  @Field(() => OrderStatus)
  orderStatus: typeof OrderStatus

  @Field(() => ShippingMethod, { nullable: true })
  shippingMethod?: typeof ShippingMethod

  @Field({ nullable: true })
  channelId?: string

  @Field(() => Channel, { nullable: true })
  channel?: Channel

  @Field(() => String, { nullable: true })
  currencyCode: string | null

  @Field(() => String)
  itemsSubtotal: string

  @Field(() => [OrderItem])
  orderItems: OrderItem[]

  @Field()
  updatedAt: string

  @Field()
  createdAt: string
}
