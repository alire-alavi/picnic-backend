import { Prisma } from '@prisma/client'
import { getItemsSubtotal } from './order-amounts'

describe('Cart amounts', () => {
  it('retains the precision of the saved line price when multiplying quantities', () => {
    const subtotal = getItemsSubtotal([
      {
        price: new Prisma.Decimal('12345678901234567890.0123456789'),
        quantity: 2,
      },
      { price: new Prisma.Decimal('0.0000000001'), quantity: 1 },
    ])

    expect(subtotal.toFixed()).toBe('24691357802469135780.0246913579')
  })
})
