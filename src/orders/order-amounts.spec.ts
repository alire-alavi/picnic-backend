import { Prisma } from '@prisma/client'
import { getItemTotal, getItemsSubtotal } from './order-amounts'

describe('Cart amounts', () => {
  it('returns exact decimal line totals for the cart display', () => {
    expect(
      getItemTotal({
        price: new Prisma.Decimal('9007199254740993.00001'),
        quantity: 3,
      }).toFixed(),
    ).toBe('27021597764222979.00003')
  })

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
