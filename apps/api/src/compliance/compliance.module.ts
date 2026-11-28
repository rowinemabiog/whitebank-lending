import { Module } from '@nestjs/common';
import { AmlEscalationsController } from './aml-escalations.controller';
import { AmlEscalationsService } from './aml-escalations.service';

@Module({ controllers: [AmlEscalationsController], providers: [AmlEscalationsService] })
export class ComplianceModule {}
