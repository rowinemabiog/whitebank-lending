import { Module } from '@nestjs/common';
import { ProductsModule } from '../products';
import { CasesController } from './cases.controller';
import { CasesService } from './cases.service';

@Module({ imports: [ProductsModule], controllers: [CasesController], providers: [CasesService] })
export class WorkflowModule {}
