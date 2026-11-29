import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { formatMoney } from '../common/money';
import { CurrentStaff, Roles, type StaffPrincipal } from '../platform';
import { CaseDto, CaseRecommendationDto, toDto, toRecommendation } from './cases.controller';
import { CasesService } from './cases.service';

export class ApprovalAuthorityDto {
  @ApiProperty({ example: '1000000.00', description: 'The highest amount the user may approve' })
  limit!: string;

  @ApiProperty({ type: [String], example: ['A', 'B', 'C'] })
  grades!: string[];
}

export class ApprovalCaseDto extends CaseDto {
  @ApiProperty({ type: String, nullable: true, example: 'C', description: 'Null without a score' })
  grade!: string | null;

  @ApiProperty({ type: CaseRecommendationDto, description: 'The latest recommendation' })
  recommendation!: CaseRecommendationDto;
}

export class ApprovalsDto {
  @ApiProperty({
    type: ApprovalAuthorityDto,
    nullable: true,
    description: "The signed-in user's approval authority; null when none",
  })
  authority!: ApprovalAuthorityDto | null;

  @ApiProperty({
    type: [ApprovalCaseDto],
    description: 'Cases in approval, newest submission first',
  })
  cases!: ApprovalCaseDto[];
}

@ApiTags('cases')
@Roles('approver')
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly cases: CasesService) {}

  @Get()
  @ApiOkResponse({ type: ApprovalsDto })
  async list(@CurrentStaff() staff: StaffPrincipal): Promise<ApprovalsDto> {
    const a = staff.approvalAuthority;
    return {
      authority: a && { limit: formatMoney(a.limit), grades: a.grades },
      cases: (await this.cases.awaitingApproval(staff.tenantId)).map((c) => ({
        ...toDto(c),
        grade: c.grade,
        recommendation: toRecommendation(c.recommendation),
      })),
    };
  }
}
