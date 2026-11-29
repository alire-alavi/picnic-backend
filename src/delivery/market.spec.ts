import { quoteDelivery } from './market'

const tehran = { country: 'ایران', city: ' تهران ' }

describe('Delivery quote', () => {
  it('quotes Iran Post in the cart currency before checkout', () => {
    const previousAmount = process.env.IRAN_POST_TOMAN
    delete process.env.IRAN_POST_TOMAN
    try {
      expect(quoteDelivery(tehran, 'IRT')).toMatchObject({
        currencyCode: 'IRT',
        options: expect.arrayContaining([
          {
            method: 'IRAN_POST',
            charge: 'ADD_TO_ORDER',
            amount: '144000',
            minimumDays: 1,
            maximumDays: 3,
            pickupAddress: null,
          },
        ]),
      })
    } finally {
      if (previousAmount !== undefined) {
        process.env.IRAN_POST_TOMAN = previousAmount
      }
    }
  })
})

const unsupportedDestination = expect.objectContaining({
  extensions: { code: 'UNSUPPORTED_DELIVERY_DESTINATION' },
})
const unsupportedCurrency = expect.objectContaining({
  extensions: { code: 'UNSUPPORTED_DELIVERY_CURRENCY' },
})

describe('Delivery restrictions', () => {
  it('rejects Iran Post and Snapp destinations outside Tehran', () => {
    const shiraz = { country: 'ایران', city: 'شیراز' }

    expect(() => quoteDelivery(shiraz, 'IRT')).toThrow(unsupportedDestination)
  })

  it('rejects a different currency instead of converting prices', () => {
    expect(() => quoteDelivery(tehran, 'USD')).toThrow(unsupportedCurrency)
  })

  it('leaves the destination-specific Snapp fare for the carrier to collect', () => {
    const quote = quoteDelivery({ country: 'IR', city: 'Tehran' }, 'IRT')

    expect(quote.options).toContainEqual({
      method: 'SNAPP',
      charge: 'PAY_CARRIER',
      amount: null,
      minimumDays: 1,
      maximumDays: 2,
      pickupAddress: null,
    })
  })

  it('quotes pickup for free at the configured address', () => {
    const quote = quoteDelivery(tehran, 'IRT')

    expect(quote.options).toContainEqual({
      method: 'PICKUP',
      charge: 'FREE',
      amount: '0',
      minimumDays: null,
      maximumDays: null,
      pickupAddress: 'تهران، خیابان ۱۷ شهریور کوچه شهید متخاوری پلاک ۴',
    })
  })
})
