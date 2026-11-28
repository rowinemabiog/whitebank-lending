import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { BusinessDaysService } from './business-days.service';
import { CalendarController } from './calendar.controller';
import { Holiday } from './holiday.entity';

// Phase 1 is one bank per deployment; LND-PLT-001 replaces this with the signed-in identity.
const tenantIdProvider = {
  provide: 'TENANT_ID',
  useFactory: () => {
    const tenantId = process.env.TENANT_ID;
    if (!tenantId || !isUUID(tenantId)) throw new Error('TENANT_ID must be set to a UUID');
    return tenantId;
  },
};

@Module({
  imports: [TypeOrmModule.forFeature([Holiday])],
  controllers: [CalendarController],
  providers: [tenantIdProvider, BusinessDaysService],
  exports: [BusinessDaysService],
})
export class PlatformModule {}
