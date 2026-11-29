import { Module } from '@nestjs/common'
import { PrismaModule } from '../prisma/prisma.module'
import { OrdersService } from './orders.service'
import { OrderItemsResolver, OrdersResolver } from './orders.resolver'
import { ProductsModule } from '../products/products.module'
import { ProcurementModule } from '../procurement/procurement.module'
import { ShoppingCartService } from './shopping-cart.service'
import { ShoppingCartResolver } from './shopping-cart.resolver'
import { StorageModule } from '../storage/storage.module'

@Module({
  imports: [StorageModule, ProductsModule, PrismaModule, ProcurementModule],
  providers: [
    OrdersService,
    OrdersResolver,
    OrderItemsResolver,
    ShoppingCartResolver,
    ShoppingCartService,
  ],
})
export class OrdersModule {}
