import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IntegrationHubModule } from '../integration-hub';
import { ProductsModule } from '../products';
import { Application, ConsentRecord } from './application.entity';
import { AssistedIntakeController } from './assisted-intake.controller';
import { CustomersController } from './customers.controller';
import { ApplicationsController } from './intake.controller';
import { IntakeService } from './intake.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Application, ConsentRecord]),
    ProductsModule,
    IntegrationHubModule,
  ],
  controllers: [ApplicationsController, CustomersController, AssistedIntakeController],
  providers: [IntakeService],
  exports: [IntakeService],
})
export class IntakeModule {}
