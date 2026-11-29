import { Prisma } from '@prisma/client'
import { getLegacyCartPrice } from './legacy-cart-price'

const price = (amount: string, code: string, isActive = true) => ({
  amount: new Prisma.Decimal(amount),
  currency: { code, isActive },
})

describe('Legacy toman cart price', () => {
  const product = { id: 'product', price: new Prisma.Decimal('100') }

  it('uses active toman pricing independently of the base and first prices', () => {
    const productPrices = [price('100', 'USD'), price('200000', 'IRT')]
    expect(getLegacyCartPrice({ ...product, productPrices }).toFixed()).toBe(
      '200000',
    )
  })

  it('rejects explicit foreign or inactive prices', () => {
    const productPrices = [price('100', 'USD'), price('200000', 'IRT', false)]
    expect(() => getLegacyCartPrice({ ...product, productPrices })).toThrow(
      'no active toman price',
    )
  })

  it('keeps the historical base amount for products that have no price rows', () => {
    expect(getLegacyCartPrice({ ...product, productPrices: [] }).toFixed()).toBe(
      '100',
    )
  })
})
