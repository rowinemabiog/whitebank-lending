import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import { formatMoney } from '../common/money';
import { IntakeService } from '../intake';
import { ProviderUnavailable, StatementAnalysisClient } from '../integration-hub';
import { CasesService } from '../workflow';
import {
  ApplicationDocument,
  StatementAnalysisRecord,
  type AnalysisOutcome,
  type UploadContentType,
} from './statement.entity';

export interface StatementUpload {
  originalname: string;
  buffer: Buffer;
}

const SIGNATURES: [UploadContentType, Buffer][] = [
  ['application/pdf', Buffer.from('%PDF-')],
  ['image/jpeg', Buffer.from([0xff, 0xd8, 0xff])],
  ['image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
];

export const sniff = (content: Buffer): UploadContentType | null =>
  SIGNATURES.find(([, magic]) => content.subarray(0, magic.length).equals(magic))?.[0] ?? null;

const ANALYSIS_ACTIONS: Record<AnalysisOutcome, string> = {
  analysed: 'Bank statements analysed',
  no_analysis: 'Bank statements could not be analysed',
  unavailable: 'Bank statement analysis unavailable',
};

type AnalysisRow = Pick<StatementAnalysisRecord, 'outcome'> & Partial<StatementAnalysisRecord>;

@Injectable()
export class StatementsService {
  constructor(
    private readonly db: DataSource,
    private readonly intake: IntakeService,
    private readonly cases: CasesService,
    private readonly analysis: StatementAnalysisClient,
  ) {}

  async upload(
    tenantId: string,
    customerRef: string,
    applicationId: string,
    files: StatementUpload[],
    simulatedBy?: string,
  ): Promise<ApplicationDocument[] | null> {
    const application = await this.intake.get(tenantId, applicationId);
    if (!application || application.customerRef !== customerRef) return null;
    if (!files.length) throw new BadRequestException('Attach 1 to 3 files');
    const typed = files.map((f) => {
      const contentType = sniff(f.buffer);
      if (!contentType)
        throw new UnprocessableEntityException(`${f.originalname} is not a PDF, JPEG or PNG`);
      return { name: f.originalname, contentType, content: f.buffer };
    });
    if (!(await this.cases.openRequest(tenantId, applicationId)))
      throw new ConflictException('No document request is open for this application');
    const row = await this.analyse(
      customerRef,
      typed.map((f) => ({ fileName: f.name, contentType: f.contentType, content: f.content })),
    );
    return this.cases.fulfilRequest(
      tenantId,
      applicationId,
      ANALYSIS_ACTIONS[row.outcome],
      async (tx, requestId) => {
        await tx.insert(StatementAnalysisRecord, { ...row, tenantId, applicationId, requestId });
        return tx.save(
          typed.map((f) =>
            tx.create(ApplicationDocument, {
              tenantId,
              applicationId,
              requestId,
              documentType: 'bank_statements',
              name: f.name,
              contentType: f.contentType,
              sizeBytes: f.content.length,
              sha256: createHash('sha256').update(f.content).digest('hex'),
              content: f.content,
            }),
          ),
        );
      },
      simulatedBy ? `Uploaded bank statements · simulated by ${simulatedBy}` : undefined,
    );
  }

  private async analyse(
    applicantRef: string,
    statements: { fileName: string; contentType: string; content: Buffer }[],
  ): Promise<AnalysisRow> {
    try {
      const r = await this.analysis.analyse({ applicantRef, statements });
      if (r.outcome === 'no-analysis')
        return { outcome: 'no_analysis', providerMode: r.providerMode };
      return {
        outcome: 'analysed',
        providerMode: r.providerMode,
        averageMonthlySalaryCredit: r.averageMonthlySalaryCredit,
        monthsCovered: r.monthsCovered,
        monthsWithSalaryCredit: r.monthsWithSalaryCredit,
        recurringObligations: r.recurringObligations.map((o) => ({
          description: o.description,
          monthlyAmount: formatMoney(o.monthlyAmount),
        })),
        averageDailyBalance: r.averageDailyBalance,
        returnedItems: r.returnedItems,
      };
    } catch (e) {
      if (!(e instanceof ProviderUnavailable)) throw e;
      return { outcome: 'unavailable', unavailableReason: e.reason };
    }
  }

  async forApplication(
    tenantId: string,
    applicationId: string,
  ): Promise<{ uploads: ApplicationDocument[]; analysis: StatementAnalysisRecord | null }> {
    const [uploads, analysis] = await Promise.all([
      this.db.getRepository(ApplicationDocument).find({
        where: { tenantId, applicationId },
        order: { uploadedAt: 'ASC', name: 'ASC' },
      }),
      this.db.getRepository(StatementAnalysisRecord).findOne({
        where: { tenantId, applicationId },
        order: { analysedAt: 'DESC', id: 'DESC' },
      }),
    ]);
    return { uploads, analysis };
  }
}
