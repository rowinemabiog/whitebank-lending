import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthGuard } from './auth';
import { AuthController, MeController } from './auth.controller';
import { BusinessDaysService } from './business-days.service';
import { CalendarController } from './calendar.controller';
import { Holiday } from './holiday.entity';
import { ChannelClientRegistration, OAuthController } from './oauth.controller';
import { ChannelClient, ChannelToken } from './channel-client.entity';
import { StaffSession, StaffUser } from './staff-identity.entity';
import { Tenant } from './tenant.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Holiday,
      StaffUser,
      StaffSession,
      Tenant,
      ChannelClient,
      ChannelToken,
    ]),
  ],
  controllers: [AuthController, MeController, CalendarController, OAuthController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    BusinessDaysService,
    ChannelClientRegistration,
  ],
  exports: [BusinessDaysService],
})
export class PlatformModule {}
