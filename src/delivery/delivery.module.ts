import { Module } from '@nestjs/common'
import { PrismaModule } from '../prisma/prisma.module'
import { DeliveryResolver } from './delivery.resolver'
import { DeliveryService } from './delivery.service'

@Module({
  imports: [PrismaModule],
  providers: [DeliveryResolver, DeliveryService],
})
export class DeliveryModule {}
