import { Module } from '@nestjs/common';
import { DecisioningModule } from '../decisioning';
import { IntakeModule } from '../intake';
import { IntegrationHubModule } from '../integration-hub';
import { ProductsModule } from '../products';
import { WorkflowModule } from '../workflow';
import { ApplicationStatusController } from './application-status.controller';
import { ApplicationStatusService } from './application-status.service';
import { OffersController } from './offers.controller';
import { OffersService } from './offers.service';

@Module({
  imports: [IntakeModule, ProductsModule, IntegrationHubModule, WorkflowModule, DecisioningModule],
  controllers: [OffersController, ApplicationStatusController],
  providers: [OffersService, ApplicationStatusService],
  exports: [OffersService],
})
export class SelfServiceModule {}
