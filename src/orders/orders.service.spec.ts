import { OrderStatus, Prisma } from '@prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { OrdersService } from './orders.service'

describe('Pending order submission', () => {
  it('requires a fresh delivery selection if the saved shipping address changed', async () => {
    const tx = {
      order: {
        findUnique: jest.fn().mockResolvedValue({
          orderStatus: OrderStatus.PENDING,
          orderItems: [
            {
              currencyCode: 'IRT',
              quantity: 1,
              price: new Prisma.Decimal('300000'),
            },
          ],
          delivery: {
            addressId: 'address',
            currencyCode: 'IRT',
            subtotal: new Prisma.Decimal('300000'),
            method: 'IRAN_POST',
            destination: 'ایران، تهران، تهران، خیابان اول، 1234567890',
          },
        }),
        update: jest.fn(),
      },
      address: {
        findUnique: jest.fn().mockResolvedValue({
          country: 'ایران',
          state: 'فارس',
          city: 'شیراز',
          street: 'خیابان اول',
          zipCode: '1234567890',
        }),
      },
    }
    const prisma = {
      $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx),
    } as unknown as PrismaService
    const service = new OrdersService(prisma)

    await expect(
      service.updateOrder('buyer', 'cart', {
        orderStatus: OrderStatus.SUBMITTED,
      }),
    ).rejects.toThrow(
      'Confirm delivery for the current cart before submitting the order',
    )
  })
})

describe('Buyer order transitions', () => {
  it.each([
    [OrderStatus.PENDING, OrderStatus.SHIPPING],
    [OrderStatus.PENDING, OrderStatus.COMPLETED],
    [OrderStatus.SUBMITTED, OrderStatus.PENDING],
    [OrderStatus.CANCELLED, OrderStatus.SUBMITTED],
  ])('refuses %s to %s without writing the order', async (current, requested) => {
    const update = jest.fn()
    const tx = {
      order: { findUnique: jest.fn().mockResolvedValue({ orderStatus: current }), update },
    }
    const prisma = {
      $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx),
    } as unknown as PrismaService
    const service = new OrdersService(prisma)

    await expect(
      service.updateOrder('buyer', 'cart', { orderStatus: requested }),
    ).rejects.toThrow('This order change is unavailable to buyers')
    expect(update).not.toHaveBeenCalled()
  })
})
