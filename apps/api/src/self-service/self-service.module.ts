import { Module } from '@nestjs/common';
import { IntakeModule } from '../intake';
import { IntegrationHubModule } from '../integration-hub';
import { ProductsModule } from '../products';
import { OffersController } from './offers.controller';
import { OffersService } from './offers.service';

@Module({
  imports: [IntakeModule, ProductsModule, IntegrationHubModule],
  controllers: [OffersController],
  providers: [OffersService],
})
export class SelfServiceModule {}
