import {
  BeforeApplicationShutdown,
  ConflictException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, IsNull } from 'typeorm';
import { EventBus } from '../common/events';
import { IntakeService } from '../intake';
import {
  CoreBankingClient,
  EnvelopeNotFound,
  EsignatureClient,
  ProviderUnavailable,
  type EsignDocument,
  type ProviderMode,
  type SignatureCertificate,
} from '../integration-hub';
import { ProductsService } from '../products';
import { OffersService } from '../self-service';
import { Agreement, DOCUMENT_KINDS, LoanDocument, type DocumentKind } from './agreement.entity';
import { renderLoanDocuments } from './templates';

export type DocumentStatus = 'generated' | 'sent' | 'signed';

export interface CaseDocument {
  id: string;
  kind: DocumentKind;
  name: string;
  templateVersion: string;
  status: DocumentStatus;
  providerMode: ProviderMode;
  sha256: string;
  verified: boolean;
  generatedAt: Date;
  content: string;
}

type Signer = Pick<Agreement, 'id' | 'tenantId' | 'customerRef'>;

const sha256 = (content: string) => createHash('sha256').update(content, 'utf8').digest('hex');

@Injectable()
export class DocumentsService implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(DocumentsService.name);
  private readonly running = new Set<Promise<void>>();

  constructor(
    private readonly bus: EventBus,
    private readonly db: DataSource,
    private readonly intake: IntakeService,
    private readonly products: ProductsService,
    private readonly offers: OffersService,
    private readonly core: CoreBankingClient,
    private readonly esign: EsignatureClient,
  ) {}

  onModuleInit(): void {
    this.bus.on('OfferAccepted', 'documents.agreements', (e) => {
      const run = this.onAccepted(e.tenantId, e.payload.applicationId);
      this.running.add(run);
      const done = () => this.running.delete(run);
      run.then(done, done);
      return run;
    });
  }

  // In-flight generations finish before TypeORM closes the connection (onApplicationShutdown).
  beforeApplicationShutdown(): Promise<unknown> {
    return Promise.allSettled(this.running);
  }

  private async onAccepted(tenantId: string, applicationId: string): Promise<void> {
    const agreement = await this.generate(tenantId, applicationId);
    if (!agreement) return;
    try {
      await this.openEnvelope(agreement);
    } catch (e) {
      if (!(e instanceof ProviderUnavailable)) throw e;
      this.logger.warn(`agreement ${agreement.id}: e-signature unavailable, envelope deferred`);
    }
  }

  /** Renders and stores the three documents once per application; null when not accepted or already generated. */
  async generate(tenantId: string, applicationId: string): Promise<Signer | null> {
    const application = await this.intake.get(tenantId, applicationId);
    if (!application) return null;
    const { customerRef } = application;
    const offer = await this.offers.get(tenantId, customerRef, applicationId);
    if (!offer?.acceptedAt) return null;
    const product = await this.products.getVersion(
      tenantId,
      application.productCode,
      application.productVersion,
    );
    const quote = await this.core.quote(
      offer.coreProductCode,
      offer.amount,
      offer.tenorMonths,
      offer.annualRate,
    );
    const documents = renderLoanDocuments({
      borrowerName: application.fullName,
      customerRef,
      applicationId,
      productName: product?.name ?? application.productCode,
      amount: offer.amount,
      tenorMonths: offer.tenorMonths,
      annualRate: offer.annualRate,
      fee: offer.fee,
      disclosureVersion: offer.disclosureVersion,
      acceptedAt: offer.acceptedAt,
      generatedAt: new Date(),
      quote,
    });

    return this.db.transaction(async (tx) => {
      const { raw } = await tx
        .createQueryBuilder()
        .insert()
        .into(Agreement)
        .values({ tenantId, applicationId, customerRef })
        .orIgnore()
        .returning('id')
        .execute();
      const id = (raw as { id: string }[])[0]?.id;
      if (!id) return null;
      await tx
        .getRepository(LoanDocument)
        .insert(
          documents.map((d) => ({ ...d, tenantId, agreementId: id, sha256: sha256(d.content) })),
        );
      return { id, tenantId, customerRef };
    });
  }

  private async openEnvelope({ id, tenantId, customerRef }: Signer): Promise<string> {
    const documents = await this.documentsOf(tenantId, id);
    const { envelopeId } = await this.esign.createEnvelope({
      documents: documents.map((d) => ({
        name: d.name,
        content: Buffer.from(d.content, 'utf8'),
      })) as [EsignDocument, ...EsignDocument[]],
      signer: { signerRef: customerRef },
    });
    await this.db
      .getRepository(Agreement)
      .update({ id, tenantId, signedAt: IsNull() }, { envelopeId });
    return envelopeId;
  }

  /** Null when the tenant has no such application for this borrower. */
  async sign(
    tenantId: string,
    customerRef: string,
    applicationId: string,
  ): Promise<{ certificate: SignatureCertificate; created: boolean } | null> {
    const agreements = this.db.getRepository(Agreement);
    const where = { tenantId, applicationId, customerRef };
    let agreement = await agreements.findOneBy(where);
    if (!agreement) {
      const application = await this.intake.get(tenantId, applicationId);
      if (application?.customerRef !== customerRef) return null;
      const offer = await this.offers.get(tenantId, customerRef, applicationId);
      if (!offer?.acceptedAt) throw new ConflictException('The offer is not accepted yet');
      await this.generate(tenantId, applicationId);
      agreement = await agreements.findOneByOrFail(where);
    }
    if (agreement.certificate) return { certificate: agreement.certificate, created: false };

    const signer = { signerRef: customerRef };
    let certificate: SignatureCertificate;
    try {
      certificate = await this.esign.sign(
        agreement.envelopeId ?? (await this.openEnvelope(agreement)),
        signer,
      );
    } catch (e) {
      if (!(e instanceof EnvelopeNotFound)) throw e;
      certificate = await this.esign.sign(await this.openEnvelope(agreement), signer);
    }

    const { raw } = await this.db
      .createQueryBuilder()
      .update(Agreement)
      .set({
        envelopeId: certificate.envelopeId,
        signedAt: new Date(certificate.signedAt),
        certificate,
      })
      .where({ id: agreement.id, tenantId, signedAt: IsNull() })
      .returning('id')
      .execute();
    const anotherSignWon = !(raw as unknown[]).length;
    if (anotherSignWon) {
      const stored = await agreements.findOneByOrFail({ id: agreement.id, tenantId });
      return { certificate: stored.certificate!, created: false };
    }
    this.bus.publish('AgreementSigned', tenantId, { applicationId, agreementId: agreement.id });
    return { certificate, created: true };
  }

  async listForApplication(
    tenantId: string,
    applicationId: string,
  ): Promise<{ documents: CaseDocument[]; certificate: SignatureCertificate | null }> {
    const agreement = await this.db.getRepository(Agreement).findOneBy({ tenantId, applicationId });
    if (!agreement) return { documents: [], certificate: null };
    const { certificate } = agreement;
    const status: DocumentStatus = certificate
      ? 'signed'
      : agreement.envelopeId
        ? 'sent'
        : 'generated';
    const documents = (await this.documentsOf(tenantId, agreement.id)).map((d) => ({
      id: d.id,
      kind: d.kind,
      name: d.name,
      templateVersion: d.templateVersion,
      status,
      providerMode: d.providerMode,
      sha256: d.sha256,
      verified:
        sha256(d.content) === d.sha256 &&
        (!certificate || certificate.documents.find((c) => c.name === d.name)?.sha256 === d.sha256),
      generatedAt: d.generatedAt,
      content: d.content,
    }));
    return { documents, certificate };
  }

  private async documentsOf(tenantId: string, agreementId: string): Promise<LoanDocument[]> {
    const rows = await this.db.getRepository(LoanDocument).findBy({ tenantId, agreementId });
    return rows.sort((a, b) => DOCUMENT_KINDS.indexOf(a.kind) - DOCUMENT_KINDS.indexOf(b.kind));
  }
}
