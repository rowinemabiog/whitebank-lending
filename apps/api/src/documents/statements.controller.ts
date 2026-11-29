import {
  Body,
  CallHandler,
  Controller,
  ExecutionContext,
  NestInterceptor,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  PayloadTooLargeException,
  Post,
  UnprocessableEntityException,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiProperty,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { formatMoney } from '../common/money';
import type { ProviderMode } from '../integration-hub';
import { Channel, CurrentChannel, type ChannelPrincipal } from '../platform';
import { DOCUMENT_TYPES, type DocumentType } from '../workflow';
import { PROVIDER_MODES } from './signature.controller';
import {
  ANALYSIS_OUTCOMES,
  MAX_UPLOAD_BYTES,
  UPLOAD_CONTENT_TYPES,
  type AnalysisOutcome,
  type ApplicationDocument,
  type StatementAnalysisRecord,
  type UploadContentType,
} from './statement.entity';
import { StatementsService, type StatementUpload } from './statements.service';

const MAX_FILES = 3;

export class UploadStatementsDto {
  @ApiProperty({ enum: DOCUMENT_TYPES, example: 'bank_statements' })
  @IsIn(DOCUMENT_TYPES)
  type!: DocumentType;
}

export class UploadedDocumentDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: DOCUMENT_TYPES })
  documentType!: DocumentType;

  @ApiProperty({ example: 'statement-2026-10.pdf' })
  name!: string;

  @ApiProperty({ enum: UPLOAD_CONTENT_TYPES, description: "From the file's signature" })
  contentType!: UploadContentType;

  @ApiProperty({ type: 'integer', example: 48213, description: 'Bytes' })
  size!: number;

  @ApiProperty({ description: 'SHA-256 of the content, 64 hex characters' })
  sha256!: string;

  @ApiProperty({ format: 'date-time' })
  uploadedAt!: Date;
}

export class UploadedDocumentsDto {
  @ApiProperty({ type: [UploadedDocumentDto] })
  documents!: UploadedDocumentDto[];
}

export class ObligationDto {
  @ApiProperty({ example: 'Credit card payment' })
  description!: string;

  @ApiProperty({ example: '6000.00', description: 'A decimal string' })
  monthlyAmount!: string;
}

export class StatementAnalysisDto {
  @ApiProperty({ enum: ANALYSIS_OUTCOMES })
  outcome!: AnalysisOutcome;

  @ApiProperty({
    enum: PROVIDER_MODES,
    nullable: true,
    description: 'Null when unavailable; anything but live is not real data',
  })
  providerMode!: ProviderMode | null;

  @ApiProperty({ type: String, nullable: true, example: 'outage' })
  unavailableReason!: string | null;

  @ApiProperty({ format: 'date-time' })
  analysedAt!: Date;

  @ApiProperty({ type: String, nullable: true, example: '54800.00' })
  averageMonthlySalaryCredit!: string | null;

  @ApiProperty({ type: 'integer', nullable: true, example: 3 })
  monthsCovered!: number | null;

  @ApiProperty({ type: 'integer', nullable: true, example: 3 })
  monthsWithSalaryCredit!: number | null;

  @ApiProperty({ type: [ObligationDto], nullable: true })
  recurringObligations!: ObligationDto[] | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '18450.00',
    description: 'May be negative',
  })
  averageDailyBalance!: string | null;

  @ApiProperty({ type: 'integer', nullable: true, example: 0 })
  returnedItems!: number | null;
}

export const toUploadDto = (d: ApplicationDocument): UploadedDocumentDto => ({
  id: d.id,
  documentType: d.documentType,
  name: d.name,
  contentType: d.contentType,
  size: d.sizeBytes,
  sha256: d.sha256,
  uploadedAt: d.uploadedAt,
});

export const toAnalysisDto = (a: StatementAnalysisRecord): StatementAnalysisDto => ({
  outcome: a.outcome,
  providerMode: a.providerMode,
  unavailableReason: a.unavailableReason,
  analysedAt: a.analysedAt,
  averageMonthlySalaryCredit:
    a.averageMonthlySalaryCredit && formatMoney(a.averageMonthlySalaryCredit),
  monthsCovered: a.monthsCovered,
  monthsWithSalaryCredit: a.monthsWithSalaryCredit,
  recurringObligations: a.recurringObligations,
  averageDailyBalance: a.averageDailyBalance && formatMoney(a.averageDailyBalance),
  returnedItems: a.returnedItems,
});

class StatementFiles implements NestInterceptor {
  private readonly inner = new (FilesInterceptor('files', MAX_FILES, {
    limits: { files: MAX_FILES, fileSize: MAX_UPLOAD_BYTES },
  }))();

  async intercept(context: ExecutionContext, next: CallHandler) {
    try {
      return await this.inner.intercept(context, next);
    } catch (e) {
      if (e instanceof PayloadTooLargeException)
        throw new UnprocessableEntityException('A file is larger than 5 MB');
      throw e;
    }
  }
}

@ApiTags('documents')
@Channel()
@Controller('applications')
export class StatementsController {
  constructor(private readonly statements: StatementsService) {}

  @Post(':id/documents')
  @UseInterceptors(StatementFiles)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['type', 'files'],
      properties: {
        type: { type: 'string', enum: [...DOCUMENT_TYPES] },
        files: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_FILES,
          items: { type: 'string', format: 'binary' },
          description: 'PDF, JPEG or PNG, at most 5 MB each',
        },
      },
    },
  })
  @ApiCreatedResponse({ type: UploadedDocumentsDto, description: 'Stored; the request is closed' })
  @ApiBadRequestResponse({ description: 'Type missing or unknown, no file, or more than 3 files' })
  @ApiNotFoundResponse({ description: "Not this tenant's and this borrower's application" })
  @ApiConflictResponse({ description: 'No document request is open for the application' })
  @ApiUnprocessableEntityResponse({
    description: 'A file is not a PDF, JPEG or PNG, or is over 5 MB',
  })
  async upload(
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string,
    @Body() _body: UploadStatementsDto,
    @UploadedFiles() files: StatementUpload[] | undefined,
    @CurrentChannel() channel: ChannelPrincipal,
  ): Promise<UploadedDocumentsDto> {
    const stored = await this.statements.upload(
      channel.tenantId,
      channel.customerRef,
      id,
      files ?? [],
    );
    if (!stored) throw new NotFoundException('Application not found');
    return { documents: stored.map(toUploadDto) };
  }
}
