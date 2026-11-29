import { Body, Controller, Get, NotFoundException, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
  OmitType,
} from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { money } from '../common/money';
import { simulatedCoreEnabled, syntheticCoreCustomers } from '../integration-hub';
import { CurrentStaff, Roles, type StaffPrincipal } from '../platform';
import { CIF } from './customers.controller';
import { ApplicationDto, SubmitApplicationDto, toDto } from './intake.controller';
import { IntakeService } from './intake.service';

export class AssistedApplicationDto extends OmitType(SubmitApplicationDto, ['channel', 'cif']) {
  @ApiProperty({
    example: 'SYN-F1-PRIME',
    description: "The customer's core CIF: 1-64 letters, digits, - or _",
  })
  @Matches(CIF)
  cif!: string;
}

export class SyntheticCustomerDto {
  @ApiProperty({ example: 'SYN-F1-PRIME' })
  cif!: string;

  @ApiProperty({ example: 'Synthetic Prime Borrower' })
  fullName!: string;

  @ApiProperty({ example: 'Prime borrower: auto-approve' })
  label!: string;
}

@ApiTags('applications')
@Roles('branch', 'officer')
@Controller()
export class AssistedIntakeController {
  constructor(private readonly intake: IntakeService) {}

  @Get('synthetic-customers')
  @ApiOkResponse({ type: [SyntheticCustomerDto] })
  @ApiNotFoundResponse({
    description: 'Core banking is not simulated, or this is production',
  })
  syntheticCustomers(): SyntheticCustomerDto[] {
    if (!simulatedCoreEnabled()) throw new NotFoundException('Not found');
    return syntheticCoreCustomers();
  }

  @Post('assisted-applications')
  @ApiCreatedResponse({ type: ApplicationDto, description: 'The submitted application' })
  @ApiBadRequestResponse({ description: 'Invalid body (each field listed in errors)' })
  @ApiUnprocessableEntityResponse({
    description:
      'Missing consents, unknown product, unknown CIF, or amount, tenor or income outside the rules',
  })
  @ApiServiceUnavailableResponse({ description: 'Core banking is unavailable' })
  async submit(
    @Body() body: AssistedApplicationDto,
    @CurrentStaff() staff: StaffPrincipal,
  ): Promise<ApplicationDto> {
    const application = await this.intake.submit(staff.tenantId, body.cif, {
      productCode: body.productCode,
      amount: money(body.amount),
      tenorMonths: body.tenorMonths,
      declaredMonthlyIncome: money(body.declaredMonthlyIncome),
      fullName: body.applicant.fullName,
      birthDate: body.applicant.birthDate,
      disbursementAccountRef: body.disbursementAccountRef,
      channel: 'branch',
      consents: body.consents.map(({ type, termsVersion }) => ({ type, termsVersion })),
      cif: body.cif,
      purpose: body.purpose,
      assistedBy: { userId: staff.userId, displayName: staff.displayName },
    });
    return toDto(application);
  }
}
