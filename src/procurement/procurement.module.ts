import { Module } from '@nestjs/common'
import { PrismaModule } from '../prisma/prisma.module'
import { ProcurementResolver } from './procurement.resolver'
import { ProcurementService } from './procurement.service'

@Module({
  imports: [PrismaModule],
  providers: [ProcurementResolver, ProcurementService],
  exports: [ProcurementService],
})
export class ProcurementModule {}
