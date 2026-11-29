import { Controller, Get, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import type { ProviderMode } from '../integration-hub';
import { CurrentStaff, Roles, type StaffPrincipal } from '../platform';
import { CasesService } from '../workflow';
import { DOCUMENT_KINDS, type DocumentKind } from './agreement.entity';
import { DocumentsService, type DocumentStatus } from './documents.service';
import { PROVIDER_MODES, SignatureCertificateDto, toCertificateDto } from './signature.controller';
import {
  StatementAnalysisDto,
  toAnalysisDto,
  toUploadDto,
  UploadedDocumentDto,
} from './statements.controller';
import { StatementsService } from './statements.service';

const STATUSES = ['generated', 'sent', 'signed'] as const satisfies readonly DocumentStatus[];

export class CaseDocumentDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: DOCUMENT_KINDS, example: 'loan_agreement' })
  kind!: DocumentKind;

  @ApiProperty({ example: 'loan-agreement.html' })
  name!: string;

  @ApiProperty({ example: 'loan-agreement@1' })
  templateVersion!: string;

  @ApiProperty({
    enum: STATUSES,
    example: 'sent',
    description: 'generated; sent for signature; signed once the certificate is stored',
  })
  status!: DocumentStatus;

  @ApiProperty({
    enum: PROVIDER_MODES,
    example: 'simulated',
    description:
      'Mode of the core quote the document was built from; anything but live is not real',
  })
  providerMode!: ProviderMode;

  @ApiProperty({ description: 'SHA-256 of the stored content, 64 hex characters' })
  sha256!: string;

  @ApiProperty({
    description:
      "True when the content's SHA-256, recomputed now, equals the stored hash and, once signed, the certificate's",
  })
  verified!: boolean;

  @ApiProperty({ format: 'date-time' })
  generatedAt!: Date;

  @ApiProperty({ description: 'The HTML document' })
  content!: string;
}

export class CaseDocumentsDto {
  @ApiProperty({
    type: [CaseDocumentDto],
    description: 'Loan agreement, disclosure statement, promissory note; empty before generation',
  })
  documents!: CaseDocumentDto[];

  @ApiProperty({
    type: SignatureCertificateDto,
    nullable: true,
    description: 'Null until the borrower signs',
  })
  certificate!: SignatureCertificateDto | null;

  @ApiProperty({
    type: [UploadedDocumentDto],
    description: "The borrower's uploads, oldest first, without their content",
  })
  uploads!: UploadedDocumentDto[];

  @ApiProperty({
    type: StatementAnalysisDto,
    nullable: true,
    description: 'The latest statement analysis; null before any upload',
  })
  statementAnalysis!: StatementAnalysisDto | null;
}

@ApiTags('cases')
@Roles('branch', 'officer', 'approver')
@Controller('cases')
export class CaseDocumentsController {
  constructor(
    private readonly cases: CasesService,
    private readonly documents: DocumentsService,
    private readonly statements: StatementsService,
  ) {}

  @Get(':id/documents')
  @ApiOkResponse({ type: CaseDocumentsDto })
  @ApiBadRequestResponse({ description: 'id is not a UUID' })
  @ApiNotFoundResponse({ description: 'The tenant has no case with this id' })
  async list(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() staff: StaffPrincipal,
  ): Promise<CaseDocumentsDto> {
    const c = await this.cases.get(staff.tenantId, id);
    if (!c) throw new NotFoundException('Case not found');
    const [{ documents, certificate }, { uploads, analysis }] = await Promise.all([
      this.documents.listForApplication(staff.tenantId, c.applicationId),
      this.statements.forApplication(staff.tenantId, c.applicationId),
    ]);
    return {
      documents,
      certificate: certificate && toCertificateDto(certificate),
      uploads: uploads.map(toUploadDto),
      statementAnalysis: analysis && toAnalysisDto(analysis),
    };
  }
}
