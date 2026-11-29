import { Module } from '@nestjs/common';
import { IntakeModule } from '../intake';
import { IntegrationHubModule } from '../integration-hub';
import { ProductsModule } from '../products';
import { SelfServiceModule } from '../self-service';
import { WorkflowModule } from '../workflow';
import { CaseDocumentsController } from './case-documents.controller';
import { DocumentsService } from './documents.service';
import { SignatureController } from './signature.controller';
import { SimulatedBorrowerController } from './simulated-borrower.controller';
import { StatementsController } from './statements.controller';
import { StatementsService } from './statements.service';

@Module({
  imports: [IntakeModule, ProductsModule, SelfServiceModule, WorkflowModule, IntegrationHubModule],
  controllers: [
    SignatureController,
    CaseDocumentsController,
    StatementsController,
    SimulatedBorrowerController,
  ],
  providers: [DocumentsService, StatementsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
