import { GraphQLError } from 'graphql'
import {
  DeliveryCharge,
  DeliveryDestinationInput,
  DeliveryMarket,
  DeliveryOption,
} from './delivery.model'

const tehran = {
  countryCode: 'IR',
  city: 'تهران',
  currencyCode: 'IRT',
  countries: ['ir', 'irn', 'iran', 'ایران'],
  cities: ['tehran', 'تهران', 'شهر تهران'],
  options(): DeliveryOption[] {
    const postAmount = process.env.IRAN_POST_TOMAN ?? '144000'
    if (!/^[0-9]{1,12}$/.test(postAmount)) {
      throw new Error('IRAN_POST_TOMAN must be a whole amount in toman')
    }
    return [
      {
        method: 'SNAPP',
        charge: DeliveryCharge.PAY_CARRIER,
        amount: null,
        minimumDays: 1,
        maximumDays: 2,
        pickupAddress: null,
      },
      {
        method: 'PICKUP',
        charge: DeliveryCharge.FREE,
        amount: '0',
        minimumDays: null,
        maximumDays: null,
        pickupAddress: 'تهران، خیابان ۱۷ شهریور کوچه شهید متخاوری پلاک ۴',
      },
      {
        method: 'IRAN_POST',
        charge: DeliveryCharge.ADD_TO_ORDER,
        amount: String(Number(postAmount)),
        minimumDays: 1,
        maximumDays: 3,
        pickupAddress: null,
      },
    ]
  },
}

const markets = [tehran]

function toDeliveryMarket(market: (typeof markets)[number]): DeliveryMarket {
  return {
    countryCode: market.countryCode,
    city: market.city,
    currencyCode: market.currencyCode,
    options: market.options(),
  }
}

export function getDeliveryMarket(): DeliveryMarket {
  return toDeliveryMarket(tehran)
}

function normalize(value: string) {
  return value.trim().normalize('NFKC').toLowerCase().replaceAll('ي', 'ی')
}

export function quoteDelivery(
  destination: DeliveryDestinationInput | null,
  currencyCode: string,
): DeliveryMarket {
  const destinationMarkets = destination
    ? markets.filter(
        (candidate) =>
          candidate.countries.includes(normalize(destination.country)) &&
          candidate.cities.includes(normalize(destination.city)),
      )
    : [tehran]
  if (!destinationMarkets.length) {
    throw new GraphQLError('Delivery is unavailable for this destination', {
      extensions: { code: 'UNSUPPORTED_DELIVERY_DESTINATION' },
    })
  }
  const requestedCurrency = currencyCode.trim().toUpperCase()
  const market = destinationMarkets.find(
    (candidate) => candidate.currencyCode === requestedCurrency,
  )
  if (!market) {
    throw new GraphQLError(
      'This delivery market does not accept the requested currency',
      { extensions: { code: 'UNSUPPORTED_DELIVERY_CURRENCY' } },
    )
  }
  return toDeliveryMarket(market)
}
