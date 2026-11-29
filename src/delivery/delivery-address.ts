import { Address, AddressType, OrderDelivery, Prisma } from '@prisma/client'
import { GraphQLError } from 'graphql'
import { quoteDelivery } from './market'

export function shippingAddressWhere(id: string, userId: string) {
  return { id, userId, type: AddressType.SHIPPING }
}

export function formatShippingAddress(address: Address) {
  const { country, state, city, street, zipCode } = address
  return [country, state, city, street, zipCode].join('، ')
}

export async function matchesAddressSnapshot(
  client: Pick<Prisma.TransactionClient, 'address'>,
  userId: string,
  delivery: OrderDelivery,
) {
  if (!delivery.addressId) return delivery.method === 'PICKUP'
  const address = await client.address.findUnique({
    where: shippingAddressWhere(delivery.addressId, userId),
  })
  if (!address) return false
  if (delivery.method !== 'PICKUP') {
    return delivery.destination === formatShippingAddress(address)
  }

  try {
    const market = quoteDelivery(address, delivery.currencyCode)
    const pickup = market.options.find(({ method }) => method === 'PICKUP')
    return pickup?.pickupAddress === delivery.destination
  } catch (error) {
    if (error instanceof GraphQLError) return false
    throw error
  }
}
