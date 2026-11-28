import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StaffAuthGuard } from './auth';
import { AuthController, MeController } from './auth.controller';
import { BusinessDaysService } from './business-days.service';
import { CalendarController } from './calendar.controller';
import { Holiday } from './holiday.entity';
import { StaffSession, StaffUser } from './staff-identity.entity';
import { Tenant } from './tenant.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Holiday, StaffUser, StaffSession, Tenant])],
  controllers: [AuthController, MeController, CalendarController],
  providers: [{ provide: APP_GUARD, useClass: StaffAuthGuard }, BusinessDaysService],
  exports: [BusinessDaysService],
})
export class PlatformModule {}
