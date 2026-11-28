import {
  Body,
  Controller,
  Get,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, Matches } from 'class-validator';
import type { Response } from 'express';
import { Decimal, formatMoney } from '../common/money';
import { Channel, CurrentChannel, type ChannelPrincipal } from '../platform';
import type { AcceptanceChannel, Offer } from './offer.entity';
import { DISCLOSURE_VERSION, OffersService, type QuotedOffer } from './offers.service';

const CHANNELS = ['mobile', 'web'] as const;
const PROVIDER_MODES = ['simulated', 'sandbox', 'live'] as const;

const formatRate = (d: Decimal) => d.toFixed(Math.max(2, d.decimalPlaces()));

export class AcceptOfferDto {
  @ApiPropertyOptional({
    example: true,
    description: 'Must be true: the borrower acknowledged the disclosure statement',
  })
  @IsOptional()
  @IsBoolean()
  acknowledged?: boolean;

  @ApiProperty({
    example: DISCLOSURE_VERSION,
    description: "The offer's disclosure version the borrower was shown",
  })
  @Matches(/^[A-Za-z0-9._-]{1,32}$/)
  disclosureVersion!: string;

  @ApiProperty({ enum: CHANNELS, example: 'mobile' })
  @IsIn(CHANNELS)
  channel!: AcceptanceChannel;
}

export class OfferAcceptanceDto {
  @ApiProperty({ format: 'date-time', description: 'When the system recorded the acceptance' })
  acceptedAt!: string;

  @ApiProperty({ enum: CHANNELS, example: 'mobile' })
  channel!: AcceptanceChannel;

  @ApiProperty({ example: DISCLOSURE_VERSION })
  disclosureVersion!: string;
}

export class OfferDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty({ enum: ['pending', 'accepted'], example: 'pending' })
  status!: 'pending' | 'accepted';

  @ApiProperty({
    enum: PROVIDER_MODES,
    example: 'simulated',
    description: 'Core provider mode that quoted the figures; anything but live is not real',
  })
  providerMode!: (typeof PROVIDER_MODES)[number];

  @ApiProperty({ example: '150000.00', description: 'A decimal string' })
  amount!: string;

  @ApiProperty({ type: 'integer', example: 24 })
  tenorMonths!: number;

  @ApiProperty({ example: '14.40', description: 'Nominal percent a year, a decimal string' })
  annualRate!: string;

  @ApiProperty({ example: '8050.00', description: 'Regular monthly installment from core' })
  installment!: string;

  @ApiProperty({ example: '43200.00' })
  totalInterest!: string;

  @ApiProperty({ example: '1500.00', description: "The product version's fixed fee" })
  fee!: string;

  @ApiProperty({ example: '44700.00', description: 'Total interest plus the fee' })
  totalCostOfCredit!: string;

  @ApiProperty({ example: '193200.00', description: 'Principal plus total interest, from core' })
  totalRepayable!: string;

  @ApiProperty({
    example: '28.81',
    description: "Core's effective interest rate, percent a year; it does not include the fee",
  })
  eir!: string;

  @ApiProperty({ example: DISCLOSURE_VERSION })
  disclosureVersion!: string;

  @ApiProperty({ format: 'date-time' })
  offeredAt!: string;

  @ApiProperty({ type: OfferAcceptanceDto, nullable: true })
  acceptance!: OfferAcceptanceDto | null;
}

const toDto = (o: QuotedOffer): OfferDto => ({
  id: o.id,
  applicationId: o.applicationId,
  status: o.acceptedAt ? 'accepted' : 'pending',
  providerMode: o.providerMode,
  amount: formatMoney(o.amount),
  tenorMonths: o.tenorMonths,
  annualRate: formatRate(o.annualRate),
  installment: formatMoney(o.installment),
  totalInterest: formatMoney(o.totalInterest),
  fee: formatMoney(o.fee),
  totalCostOfCredit: formatMoney(o.totalInterest.plus(o.fee)),
  totalRepayable: formatMoney(o.totalRepayable),
  eir: formatRate(o.eir),
  disclosureVersion: o.disclosureVersion,
  offeredAt: o.offeredAt.toISOString(),
  acceptance: toAcceptance(o),
});

const toAcceptance = (o: Offer): OfferAcceptanceDto | null =>
  o.acceptedAt && {
    acceptedAt: o.acceptedAt.toISOString(),
    channel: o.acceptanceChannel!,
    disclosureVersion: o.acceptedDisclosureVersion!,
  };

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: 404 });
const notFound = () => new NotFoundException('Offer not found');

@ApiTags('offers')
@Channel()
@Controller('applications')
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  @Get(':id/offer')
  @ApiOkResponse({ type: OfferDto, description: 'The offer and its disclosure figures' })
  @ApiNotFoundResponse({
    description: "No offer: not approved, or not this tenant's and this borrower's application",
  })
  @ApiUnprocessableEntityResponse({ description: 'Core banking does not know the product' })
  @ApiServiceUnavailableResponse({ description: 'Core banking cannot quote the offer yet' })
  async get(
    @Param('id', uuid) id: string,
    @CurrentChannel() channel: ChannelPrincipal,
  ): Promise<OfferDto> {
    const offer = await this.offers.get(channel.tenantId, channel.customerRef, id);
    if (!offer) throw notFound();
    return toDto(offer);
  }

  @Post(':id/offer/acceptance')
  @ApiCreatedResponse({ type: OfferAcceptanceDto, description: 'The acceptance, now recorded' })
  @ApiOkResponse({
    type: OfferAcceptanceDto,
    description: 'Already accepted; the first acceptance',
  })
  @ApiBadRequestResponse({ description: 'Invalid body, or X-Customer-Ref missing or malformed' })
  @ApiNotFoundResponse({ description: 'No offer for this tenant, borrower and application' })
  @ApiUnprocessableEntityResponse({
    description:
      "Disclosure not acknowledged, not the offer's disclosure version, or core banking does not know the product",
  })
  @ApiServiceUnavailableResponse({ description: 'Core banking cannot quote the offer yet' })
  async accept(
    @Param('id', uuid) id: string,
    @Body() body: AcceptOfferDto,
    @CurrentChannel() channel: ChannelPrincipal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OfferAcceptanceDto> {
    const result = await this.offers.accept(channel.tenantId, channel.customerRef, id, body);
    if (!result) throw notFound();
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return toAcceptance(result.offer)!;
  }
}
