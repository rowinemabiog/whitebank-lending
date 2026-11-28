import { Module } from '@nestjs/common';
import { DecisioningModule } from '../decisioning';
import { DocumentsModule } from '../documents';
import { IntakeModule } from '../intake';
import { IntegrationHubModule } from '../integration-hub';
import { SelfServiceModule } from '../self-service';
import { WorkflowModule } from '../workflow';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';

@Module({
  imports: [
    IntakeModule,
    SelfServiceModule,
    DocumentsModule,
    DecisioningModule,
    WorkflowModule,
    IntegrationHubModule,
  ],
  controllers: [BookingsController],
  providers: [BookingsService],
})
export class BookingModule {}
