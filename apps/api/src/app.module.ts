import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiScoringModule } from './ai-scoring';
import { BookingModule } from './booking';
import { EventsModule } from './common/events';
import { ComplianceModule } from './compliance';
import { DecisioningModule } from './decisioning';
import { dataSourceOptions } from './db/data-source';
import { DocumentsModule } from './documents';
import { HealthController } from './health.controller';
import { IntakeModule } from './intake';
import { IntegrationHubModule } from './integration-hub';
import { PlatformModule } from './platform';
import { ProductsModule } from './products';
import { SelfServiceModule } from './self-service';
import { WorkflowModule } from './workflow';

@Module({
  imports: [
    TypeOrmModule.forRoot(dataSourceOptions),
    // ponytail: one global limit; per-route limits when borrower-facing endpoints land.
    ThrottlerModule.forRoot([
      { ttl: 60_000, limit: Math.max(Number(process.env.THROTTLE_LIMIT) || 100, 1) },
    ]),
    EventsModule,
    PlatformModule,
    IntegrationHubModule,
    ProductsModule,
    AiScoringModule,
    IntakeModule,
    WorkflowModule,
    DecisioningModule,
    SelfServiceModule,
    DocumentsModule,
    BookingModule,
    ComplianceModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
