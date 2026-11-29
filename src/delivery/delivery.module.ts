import { Module } from '@nestjs/common'
import { ProcurementModule } from '../procurement/procurement.module'
import { PrismaModule } from '../prisma/prisma.module'
import { DeliveryResolver } from './delivery.resolver'
import { DeliveryService } from './delivery.service'

@Module({
  imports: [PrismaModule, ProcurementModule],
  providers: [DeliveryResolver, DeliveryService],
})
export class DeliveryModule {}
