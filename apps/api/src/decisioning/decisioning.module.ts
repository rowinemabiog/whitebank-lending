import { Module } from '@nestjs/common';
import { AiScoringModule } from '../ai-scoring';
import { IntegrationHubModule } from '../integration-hub';
import { ProductsModule } from '../products';
import { DecisionPipeline } from './decision-pipeline.service';
import { DecisionsService } from './decisions.service';

@Module({
  imports: [IntegrationHubModule, AiScoringModule, ProductsModule],
  providers: [DecisionPipeline, DecisionsService],
  exports: [DecisionsService],
})
export class DecisioningModule {}
