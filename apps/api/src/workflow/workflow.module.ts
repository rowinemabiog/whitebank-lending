import { Module } from '@nestjs/common';
import { DecisioningModule } from '../decisioning';
import { IntakeModule } from '../intake';
import { ProductsModule } from '../products';
import { CasesController } from './cases.controller';
import { CasesService } from './cases.service';

@Module({
  imports: [ProductsModule, IntakeModule, DecisioningModule],
  controllers: [CasesController],
  providers: [CasesService],
  exports: [CasesService],
})
export class WorkflowModule {}
