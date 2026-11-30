import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentStaff, Roles, type StaffPrincipal } from '../platform';
import {
  AML_ESCALATION_STATUSES,
  type AmlEscalation,
  type AmlEscalationStatus,
  type AmlListType,
} from './aml-escalation.entity';
import { AmlEscalationsService } from './aml-escalations.service';

const LIST_TYPES = ['sanctions', 'pep', 'watchlist'] as const satisfies readonly AmlListType[];

export class AmlMatchDto {
  @ApiProperty({ example: 'OFAC SDN (simulated)' })
  listName!: string;

  @ApiProperty({ example: '94% name match (synthetic)' })
  summary!: string;
}

export class AmlEscalationDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty({ example: 'Synthetic Applicant Six' })
  displayName!: string;

  @ApiProperty({ enum: LIST_TYPES, example: 'sanctions' })
  listType!: AmlListType;

  @ApiProperty({ type: [AmlMatchDto] })
  matches!: AmlMatchDto[];

  @ApiProperty({
    enum: AML_ESCALATION_STATUSES,
    example: 'open',
    description: "exported: reviewed and exported to the bank's AML system (simulated)",
  })
  status!: AmlEscalationStatus;

  @ApiProperty({ format: 'date-time' })
  openedAt!: Date;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Diane Yu',
    description: "Reviewer's display name; null while open",
  })
  reviewedBy!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reviewedAt!: Date | null;
}

const toDto = (e: AmlEscalation): AmlEscalationDto => ({
  id: e.id,
  applicationId: e.applicationId,
  displayName: e.displayName,
  listType: e.listType,
  matches: e.matches,
  status: e.status,
  openedAt: e.openedAt,
  reviewedBy: e.reviewedBy,
  reviewedAt: e.reviewedAt,
});

@ApiTags('compliance')
@Roles('compliance')
@ApiUnauthorizedResponse({ description: 'No valid staff token' })
@ApiForbiddenResponse({ description: 'The user does not have the compliance role' })
@Controller('compliance/aml-escalations')
export class AmlEscalationsController {
  constructor(private readonly escalations: AmlEscalationsService) {}

  @Get()
  @ApiOkResponse({
    type: [AmlEscalationDto],
    description: "The tenant's AML escalations, newest first",
  })
  async list(@CurrentStaff() staff: StaffPrincipal): Promise<AmlEscalationDto[]> {
    return (await this.escalations.list(staff.tenantId)).map(toDto);
  }

  @Post(':id/review')
  @HttpCode(200)
  @ApiOkResponse({
    type: AmlEscalationDto,
    description: "Reviewed and exported to the bank's AML system (simulated)",
  })
  @ApiBadRequestResponse({ description: 'id is not a UUID' })
  @ApiNotFoundResponse({ description: 'The tenant has no escalation with this id' })
  @ApiConflictResponse({ description: 'The escalation is already reviewed' })
  async review(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() staff: StaffPrincipal,
  ): Promise<AmlEscalationDto> {
    return toDto(await this.escalations.review(staff, id));
  }
}
