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
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { formatMoney } from '../common/money';
import { CurrentStaff, Roles, type StaffPrincipal } from '../platform';
import type { Booking } from './booking.entity';
import { BookingsService } from './bookings.service';

const KEY = /^[A-Za-z0-9_-]{1,64}$/;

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
}

export class ReadyCaseDto {
  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty({ example: 'Synthetic Applicant Eleven' })
  displayName!: string;

  @ApiProperty({ example: 'Personal loan' })
  productName!: string;

  @ApiProperty({ example: '150000.00' })
  amount!: string;

  @ApiProperty({ example: 24 })
  tenorMonths!: number;
}

export class PendingBookingDto extends BookingDto {
  @ApiProperty({ example: 'Synthetic Applicant Eleven' })
  displayName!: string;

  @ApiProperty({ example: '150000.00' })
  amount!: string;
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

const toBookingDto = (b: Booking): BookingDto => ({
  id: b.id,
  applicationId: b.applicationId,
  makerName: b.makerName,
  idempotencyKey: b.idempotencyKey,
  submittedAt: b.submittedAt,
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
    return { ...c, booking: c.booking && toBookingDto(c.booking) };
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
