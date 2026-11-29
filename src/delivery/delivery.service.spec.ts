import { Prisma } from '@prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { DeliveryService } from './delivery.service'

const address = {
  id: 'address',
  country: 'ایران',
  city: 'تهران',
  state: 'تهران',
  street: 'خیابان اول',
  zipCode: '1234567890',
}

function checkout() {
  const row = {
    orderId: 'cart',
    addressId: address.id,
    method: 'IRAN_POST',
    currencyCode: 'IRT',
    shippingAmount: new Prisma.Decimal('144000'),
    subtotal: new Prisma.Decimal('300000'),
    total: new Prisma.Decimal('444000'),
    minimumDays: 1,
    maximumDays: 3,
    destination: 'ایران، تهران، تهران، خیابان اول، 1234567890',
  }
  const addressLookup = jest.fn().mockResolvedValue(address)
  const tx = {
    orderDelivery: { findUnique: jest.fn().mockResolvedValue(row) },
    address: { findUnique: addressLookup },
    order: {
      findUnique: jest.fn().mockResolvedValue({
        orderItems: [
          {
            currencyCode: 'IRT',
            price: new Prisma.Decimal('300000'),
            quantity: 1,
          },
        ],
      }),
      update: jest.fn().mockImplementation(async ({ data }) => ({
        delivery: { orderId: 'cart', ...data.delivery.upsert.create },
      })),
    },
  }
  const prisma = {
    ...tx,
    $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx),
  } as unknown as PrismaService
  return { service: new DeliveryService(prisma), addressLookup }
}

describe('Saved checkout delivery', () => {
  it('checks whether a saved delivery still matches the owned address', async () => {
    const { service, addressLookup } = checkout()

    await expect(service.getSelection('buyer', 'cart')).resolves.toMatchObject({
      addressMatches: true,
    })

    addressLookup.mockResolvedValue({ ...address, street: 'خیابان دوم' })
    await expect(service.getSelection('buyer', 'cart')).resolves.toMatchObject({
      addressMatches: false,
    })

    addressLookup.mockResolvedValue(null)
    await expect(service.getSelection('buyer', 'cart')).resolves.toMatchObject({
      addressMatches: false,
    })
  })

  it('persists the selected market address for pickup while retaining the pickup location', async () => {
    const { service } = checkout()

    await expect(
      service.saveSelection('buyer', {
        orderId: 'cart',
        addressId: address.id,
        method: 'PICKUP',
        currencyCode: 'IRT',
      }),
    ).resolves.toMatchObject({
      addressId: address.id,
      addressMatches: true,
      destination: 'تهران، خیابان ۱۷ شهریور کوچه شهید متخاوری پلاک ۴',
    })
  })

  it('rejects an explicit pickup destination that has no configured market', async () => {
    const { service, addressLookup } = checkout()
    addressLookup.mockResolvedValue({ ...address, city: 'شیراز' })

    await expect(
      service.saveSelection('buyer', {
        orderId: 'cart',
        addressId: address.id,
        method: 'PICKUP',
        currencyCode: 'IRT',
      }),
    ).rejects.toMatchObject({
      extensions: { code: 'UNSUPPORTED_DELIVERY_DESTINATION' },
    })
  })
})
