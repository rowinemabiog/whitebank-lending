import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProductsModule } from '../products';
import { Application, ConsentRecord } from './application.entity';
import { ApplicationsController } from './intake.controller';
import { IntakeService } from './intake.service';

@Module({
  imports: [TypeOrmModule.forFeature([Application, ConsentRecord]), ProductsModule],
  controllers: [ApplicationsController],
  providers: [IntakeService],
  exports: [IntakeService],
})
export class IntakeModule {}
