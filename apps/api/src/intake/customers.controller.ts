import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { CoreBankingClient, type KycStatus, type ProviderMode } from '../integration-hub';
import { Channel } from '../platform';

export const CIF = /^[A-Za-z0-9_-]{1,64}$/;
export const KYC_STATUSES = ['verified', 'expired', 'none'] as const satisfies readonly KycStatus[];
export const PROVIDER_MODES = [
  'simulated',
  'sandbox',
  'live',
] as const satisfies readonly ProviderMode[];

export class CifParams {
  @ApiProperty({
    pattern: CIF.source,
    example: 'SYN-F1-PRIME',
    description: "The customer's core CIF",
  })
  @Matches(CIF)
  cif!: string;
}

export class DepositAccountDto {
  @ApiProperty({ example: 'SYN-ACCT-F1-0001' })
  accountRef!: string;

  @ApiProperty({ enum: ['savings', 'current'], example: 'savings' })
  type!: 'savings' | 'current';
}

export class CustomerPrefillDto {
  @ApiProperty({
    enum: PROVIDER_MODES,
    example: 'simulated',
    description: 'Core provider mode that produced this; anything but live is not real data',
  })
  providerMode!: (typeof PROVIDER_MODES)[number];

  @ApiProperty({ example: 'SYN-F1-PRIME' })
  cif!: string;

  @ApiProperty({ example: 'Synthetic Prime Borrower' })
  fullName!: string;

  @ApiProperty({ example: '1988-04-12', format: 'date' })
  birthDate!: string;

  @ApiProperty({ enum: KYC_STATUSES, example: 'verified' })
  kycStatus!: (typeof KYC_STATUSES)[number];

  @ApiProperty({ type: [DepositAccountDto] })
  depositAccounts!: DepositAccountDto[];
}

@ApiTags('customers')
@Channel()
@Controller('customers')
export class CustomersController {
  constructor(private readonly core: CoreBankingClient) {}

  @Get(':cif/prefill')
  @ApiOkResponse({ type: CustomerPrefillDto })
  @ApiBadRequestResponse({ description: 'Malformed CIF, or X-Customer-Ref missing or malformed' })
  @ApiNotFoundResponse({ description: 'Core does not know this CIF' })
  @ApiServiceUnavailableResponse({ description: 'Core banking is unavailable' })
  async prefill(@Param() { cif }: CifParams): Promise<CustomerPrefillDto> {
    const customer = await this.core.getCustomer(cif);
    if (!customer) throw new NotFoundException('Customer not found');
    return {
      providerMode: customer.providerMode,
      cif: customer.cif,
      fullName: customer.fullName,
      birthDate: customer.birthDate,
      kycStatus: customer.kycStatus,
      depositAccounts: customer.depositAccounts.map(({ accountRef, type }) => ({
        accountRef,
        type,
      })),
    };
  }
}
