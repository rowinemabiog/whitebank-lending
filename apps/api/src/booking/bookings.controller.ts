import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { formatMoney } from '../common/money';
import type { ProviderMode } from '../integration-hub';
import { CurrentStaff, Roles, type StaffPrincipal } from '../platform';
import type { Booking } from './booking.entity';
import { BookingsService } from './bookings.service';
import type { RepaymentScheduleLine } from './repayment-schedule-line.entity';

const KEY = /^[A-Za-z0-9_-]{1,64}$/;

export class ScheduleLineDto {
  @ApiProperty({ type: 'integer', example: 1 })
  number!: number;

  @ApiProperty({ format: 'date', example: '2027-01-04', description: 'A business day in core' })
  dueDate!: string;

  @ApiProperty({ example: '6250.00' })
  principal!: string;

  @ApiProperty({ example: '1800.00' })
  interest!: string;

  @ApiProperty({ example: '8050.00' })
  total!: string;
}

export class BookingDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty({ example: 'Marco Bautista' })
  makerName!: string;

  @ApiProperty({ example: 'bk-6f1c…' })
  idempotencyKey!: string;

  @ApiProperty({ format: 'date-time' })
  submittedAt!: Date;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Ella Reyes',
    description: 'Null until booked',
  })
  checkerName!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'SIM-LN-3F9A0C21B7' })
  coreLoanReference!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'SIM-DSB-81D2E64F0A' })
  disbursementReference!: string | null;

  @ApiProperty({
    enum: ['simulated', 'sandbox', 'live'],
    nullable: true,
    description: 'The core provider that booked the loan (LND-IH-008)',
  })
  providerMode!: ProviderMode | null;

  @ApiProperty({ type: Date, format: 'date-time', nullable: true })
  bookedAt!: Date | null;

  @ApiProperty({
    type: [ScheduleLineDto],
    description:
      'The repayment schedule core returned at booking, a read-only snapshot (ADR-0003 R1); empty until booked',
  })
  schedule!: ScheduleLineDto[];
}

export class BookingDetailDto extends BookingDto {
  @ApiProperty({ example: '150000.00', description: 'The accepted amount, the one disbursed' })
  amount!: string;

  @ApiProperty({ example: 'SYN-ACCT-F1-0001' })
  disbursementAccountRef!: string;
}

export class ReadyCaseDto {
  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty({ example: 'Synthetic Applicant Eleven' })
  displayName!: string;

  @ApiProperty({ example: 'Personal loan' })
  productName!: string;

  @ApiProperty({
    example: '150000.00',
    description: 'The accepted amount, the one booked; the requested one when no offer is accepted',
  })
  amount!: string;

  @ApiProperty({
    example: 24,
    description: 'The accepted tenor; the requested one when no offer is accepted',
  })
  tenorMonths!: number;
}

export class PendingBookingDto extends BookingDto {
  @ApiProperty({ example: 'Synthetic Applicant Eleven' })
  displayName!: string;

  @ApiProperty({
    example: '150000.00',
    description: 'The accepted amount, the one booked; the requested one when no offer is accepted',
  })
  amount!: string;

  @ApiProperty({
    example: 24,
    description: 'The accepted tenor; the requested one when no offer is accepted',
  })
  tenorMonths!: number;
}

export class ChecklistItemDto {
  @ApiProperty({ example: 'Documents signed' })
  label!: string;

  @ApiProperty()
  passed!: boolean;

  @ApiProperty({ example: 'Agreement, disclosure, promissory note' })
  detail!: string;
}

export class ChecklistDto {
  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty({ example: 'Synthetic Applicant Eleven' })
  displayName!: string;

  @ApiProperty({ description: 'True when every item passed' })
  ready!: boolean;

  @ApiProperty({
    type: [ChecklistItemDto],
    description:
      'Approvals complete, Documents signed, KYC passed, Disbursement account present, in that order',
  })
  items!: ChecklistItemDto[];

  @ApiProperty({ type: BookingDto, nullable: true, description: 'Null until submitted' })
  booking!: BookingDto | null;
}

const toBookingDto = (b: Booking, schedule: RepaymentScheduleLine[] = []): BookingDto => ({
  id: b.id,
  applicationId: b.applicationId,
  makerName: b.makerName,
  idempotencyKey: b.idempotencyKey,
  submittedAt: b.submittedAt,
  checkerName: b.checkerName,
  coreLoanReference: b.coreLoanReference,
  disbursementReference: b.disbursementReference,
  providerMode: b.providerMode,
  bookedAt: b.bookedAt,
  schedule: schedule.map((l) => ({
    number: l.number,
    dueDate: l.dueDate,
    principal: formatMoney(l.principal),
    interest: formatMoney(l.interest),
    total: formatMoney(l.total),
  })),
});

@ApiTags('bookings')
@Roles('ops')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get('ready')
  @ApiOkResponse({ type: [ReadyCaseDto], description: 'Cases in stage booking, newest first' })
  async ready(@CurrentStaff() staff: StaffPrincipal): Promise<ReadyCaseDto[]> {
    return (await this.bookings.ready(staff.tenantId)).map((c) => ({
      applicationId: c.applicationId,
      displayName: c.displayName,
      productName: c.productName,
      amount: formatMoney(c.amount),
      tenorMonths: c.tenorMonths,
    }));
  }

  @Get('pending')
  @ApiOkResponse({ type: [PendingBookingDto], description: 'Submitted, waiting for the checker' })
  async pending(@CurrentStaff() staff: StaffPrincipal): Promise<PendingBookingDto[]> {
    return (await this.bookings.pending(staff.tenantId)).map(({ booking, case: c }) => ({
      ...toBookingDto(booking),
      displayName: c.displayName,
      amount: formatMoney(c.amount),
      tenorMonths: c.tenorMonths,
    }));
  }

  @Get(':applicationId/checklist')
  @ApiOkResponse({ type: ChecklistDto })
  @ApiNotFoundResponse({ description: 'The tenant has no application with this id' })
  async checklist(
    @Param('applicationId', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string,
    @CurrentStaff() staff: StaffPrincipal,
  ): Promise<ChecklistDto> {
    const c = await this.bookings.checklist(staff.tenantId, id);
    if (!c) throw new NotFoundException('Application not found');
    return {
      ...c,
      booking: c.booking && toBookingDto(c.booking, await this.bookings.schedule(c.booking)),
    };
  }

  @Get(':applicationId')
  @Roles('branch', 'officer', 'approver', 'ops')
  @ApiOkResponse({ type: BookingDetailDto, description: 'The booking with its schedule' })
  @ApiForbiddenResponse({ description: 'Not a case or booking role' })
  @ApiNotFoundResponse({ description: 'The tenant has no booking for this application' })
  async read(
    @Param('applicationId', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string,
    @CurrentStaff() staff: StaffPrincipal,
  ): Promise<BookingDetailDto> {
    const r = await this.bookings.read(staff.tenantId, id);
    if (!r) throw new NotFoundException('Booking not found');
    return {
      ...toBookingDto(r.booking, r.schedule),
      amount: formatMoney(r.amount),
      disbursementAccountRef: r.disbursementAccountRef,
    };
  }

  @Post(':applicationId/approval')
  @Roles('opssup')
  @ApiCreatedResponse({ type: BookingDto, description: 'Booked in core and disbursed' })
  @ApiOkResponse({ type: BookingDto, description: 'Already booked; nothing was booked again' })
  @ApiForbiddenResponse({ description: 'Not a loan operations supervisor, or the maker' })
  @ApiNotFoundResponse({ description: 'The tenant has no application with this id' })
  @ApiConflictResponse({ description: 'No booking was submitted for this application' })
  @ApiUnprocessableEntityResponse({ description: 'Checklist not passed; errors lists the items' })
  @ApiServiceUnavailableResponse({ description: 'Core banking is unavailable; nothing was stored' })
  async approve(
    @Param('applicationId', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string,
    @CurrentStaff() staff: StaffPrincipal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<BookingDto> {
    const result = await this.bookings.approve(staff, id);
    if (!result) throw new NotFoundException('Application not found');
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return toBookingDto(result.booking, result.schedule);
  }

  @Post(':applicationId')
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: '1–64 of [A-Za-z0-9_-]' })
  @ApiCreatedResponse({ type: BookingDto, description: 'Submitted for the checker' })
  @ApiOkResponse({ type: BookingDto, description: 'Already submitted with this key' })
  @ApiBadRequestResponse({ description: 'Idempotency-Key missing or malformed' })
  @ApiNotFoundResponse({ description: 'The tenant has no application with this id' })
  @ApiConflictResponse({ description: 'Already submitted with another key' })
  @ApiUnprocessableEntityResponse({ description: 'Checklist not passed; errors lists the items' })
  async submit(
    @Param('applicationId', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string,
    @Headers('idempotency-key') key: string | undefined,
    @CurrentStaff() staff: StaffPrincipal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<BookingDto> {
    if (!key || !KEY.test(key))
      throw new BadRequestException('Idempotency-Key header is missing or malformed');
    const result = await this.bookings.submit(staff, id, key);
    if (!result) throw new NotFoundException('Application not found');
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return toBookingDto(result.booking);
  }
}
