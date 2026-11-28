import { Controller, Get, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Channel, CurrentChannel, type ChannelPrincipal } from '../platform';
import {
  ApplicationStatusService,
  BORROWER_STAGES,
  NEXT_ACTIONS,
  type BorrowerStage,
  type NextActionCode,
} from './application-status.service';

export class NextActionDto {
  @ApiProperty({ enum: NEXT_ACTIONS, example: 'review_offer' })
  code!: NextActionCode;

  @ApiProperty({ example: 'Review your offer' })
  label!: string;
}

export class BorrowerReasonDto {
  @ApiProperty({ example: 'POLICY_REQUIREMENTS_NOT_MET' })
  code!: string;

  @ApiProperty({ example: 'Your application does not meet our current lending requirements.' })
  text!: string;
}

export class ApplicationStatusDto {
  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty({ enum: BORROWER_STAGES, example: 'in_review' })
  stage!: BorrowerStage;

  @ApiProperty({ example: 'Your application is being reviewed.' })
  message!: string;

  @ApiProperty({ type: NextActionDto, nullable: true })
  nextAction!: NextActionDto | null;

  @ApiProperty({
    type: [BorrowerReasonDto],
    description: 'Borrower-safe decline reasons; empty unless the stage is declined',
  })
  reasons!: BorrowerReasonDto[];
}

@ApiTags('applications')
@Channel()
@Controller('applications')
export class ApplicationStatusController {
  constructor(private readonly status: ApplicationStatusService) {}

  @Get(':id/status')
  @ApiOkResponse({ type: ApplicationStatusDto, description: 'Plain-language status' })
  @ApiNotFoundResponse({ description: "Not this tenant's and this borrower's application" })
  async get(
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string,
    @CurrentChannel() channel: ChannelPrincipal,
  ): Promise<ApplicationStatusDto> {
    const status = await this.status.get(channel.tenantId, channel.customerRef, id);
    if (!status) throw new NotFoundException('Application not found');
    return status;
  }
}
