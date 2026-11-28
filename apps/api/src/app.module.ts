import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { dataSourceOptions } from './db/data-source';
import { HealthController } from './health.controller';
import { IntegrationHubModule } from './integration-hub';
import { PlatformModule } from './platform/platform.module';

@Module({
  imports: [
    TypeOrmModule.forRoot(dataSourceOptions),
    // ponytail: one global limit; per-route limits when borrower-facing endpoints land.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    PlatformModule,
    IntegrationHubModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
