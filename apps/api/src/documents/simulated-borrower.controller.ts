import {
  Body,
  ConflictException,
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';
import { IntakeService } from '../intake';
import { CurrentStaff, Roles, simulatedIdentityEnabled, type StaffPrincipal } from '../platform';
import { OffersService } from '../self-service';
import {
  CasesService,
  SIMULATED_ACTIONS,
  simulatedActionFor,
  type SimulatedAction,
} from '../workflow';
import { DocumentsService } from './documents.service';
import { StatementsService, type StatementUpload } from './statements.service';

export class SimulatedBorrowerActionDto {
  @ApiProperty({ enum: SIMULATED_ACTIONS, example: 'upload-statements' })
  @IsString()
  @IsNotEmpty()
  action!: string;
}

const SIMULATED_STATEMENTS: StatementUpload[] = ['2026-08', '2026-09', '2026-10'].map((month) => ({
  originalname: `statement-${month}.pdf`,
  buffer: Buffer.from(`%PDF-1.4\n% Synthetic bank statement for ${month}, simulated\n%%EOF\n`),
}));

const simulated = (text: string, staff: StaffPrincipal) =>
  `${text} · simulated by ${staff.displayName}`;

@ApiTags('cases')
@Roles('branch', 'officer', 'approver')
@Controller('cases')
export class SimulatedBorrowerController {
  constructor(
    private readonly cases: CasesService,
    private readonly intake: IntakeService,
    private readonly statements: StatementsService,
    private readonly offers: OffersService,
    private readonly documents: DocumentsService,
  ) {}

  @Post(':id/simulated-borrower-action')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description: 'Done as the borrower; the case history labels it simulated',
  })
  @ApiBadRequestResponse({ description: 'id is not a UUID, or action is missing' })
  @ApiForbiddenResponse({ description: 'Not branch, officer or approver' })
  @ApiNotFoundResponse({
    description: 'Simulation is off (production or not simulated identity), or no such case',
  })
  @ApiConflictResponse({ description: "The action does not apply to the case's state" })
  @ApiUnprocessableEntityResponse({
    description: 'Unknown action, or core banking does not know the product',
  })
  @ApiServiceUnavailableResponse({ description: 'Core banking or e-signature is unavailable' })
  async simulate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { action }: SimulatedBorrowerActionDto,
    @CurrentStaff() staff: StaffPrincipal,
  ): Promise<void> {
    if (!simulatedIdentityEnabled()) throw new NotFoundException('Not found');
    if (!SIMULATED_ACTIONS.includes(action as SimulatedAction))
      throw new UnprocessableEntityException(`Unknown action ${action}`);
    const { tenantId } = staff;
    const c = await this.cases.get(tenantId, id);
    if (!c) throw new NotFoundException('Case not found');
    if (simulatedActionFor(c) !== action)
      throw new ConflictException(`${action} does not apply to a case in ${c.stage}`);
    const application = await this.intake.get(tenantId, c.applicationId);
    if (!application) throw new NotFoundException('Case not found');
    const { customerRef } = application;
    const { applicationId } = c;

    if (action === 'upload-statements') {
      await this.statements.upload(
        tenantId,
        customerRef,
        applicationId,
        SIMULATED_STATEMENTS,
        staff.displayName,
      );
      return;
    }

    const at = new Date();
    if (action === 'accept-offer') {
      const offer = await this.offers.get(tenantId, customerRef, applicationId);
      if (!offer) throw new ConflictException('The offer is not ready yet');
      const result = await this.offers.accept(tenantId, customerRef, applicationId, {
        acknowledged: true,
        disclosureVersion: offer.disclosureVersion,
        channel: c.channel === 'web' ? 'web' : 'mobile',
      });
      if (!result?.created) throw new ConflictException('The offer is already accepted');
      await this.cases.noteBorrower(
        tenantId,
        applicationId,
        simulated('Accepted the offer and acknowledged the disclosure statement', staff),
        at,
      );
      return;
    }

    const result = await this.documents.sign(tenantId, customerRef, applicationId);
    if (!result) throw new NotFoundException('Case not found');
    if (!result.created) throw new ConflictException('The documents are already signed');
    await this.cases.noteBorrower(
      tenantId,
      applicationId,
      simulated('E-signed the loan documents', staff),
      at,
    );
  }
}
