import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsISO8601, IsInt, Matches, Max, Min } from 'class-validator';
import { CurrentStaff, Roles, STAFF_ROLES, type StaffPrincipal } from './auth';
import { BusinessDaysService } from './business-days.service';

export class BusinessDayQueryDto {
  @ApiProperty({ format: 'date', example: '2026-03-06', description: 'Start date (YYYY-MM-DD)' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must be a date in YYYY-MM-DD form' })
  @IsISO8601({ strict: true })
  from!: string;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    maximum: 365,
    example: 5,
    description: 'Business days after from; 0 rolls from forward to a business day',
  })
  // Only a string of digits becomes a number, so `days=` stays invalid instead of becoming 0.
  @Transform(({ value }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @IsInt()
  @Min(0)
  @Max(365)
  days!: number;
}

export class BusinessDayDto {
  @ApiProperty({ format: 'date', example: '2026-03-13' })
  date!: string;
}

@ApiTags('calendar')
@Roles(...STAFF_ROLES)
@Controller('calendar')
export class CalendarController {
  constructor(private readonly businessDays: BusinessDaysService) {}

  @Get('business-day')
  @ApiOkResponse({ type: BusinessDayDto })
  @ApiBadRequestResponse({ description: 'from or days is missing or invalid' })
  @ApiUnprocessableEntityResponse({
    description: 'No holiday calendar is loaded for a year the calculation passes through',
  })
  async businessDay(
    @Query() { from, days }: BusinessDayQueryDto,
    @CurrentStaff() staff: StaffPrincipal,
  ): Promise<BusinessDayDto> {
    return { date: await this.businessDays.addBusinessDays(staff.tenantId, from, days) };
  }
}
