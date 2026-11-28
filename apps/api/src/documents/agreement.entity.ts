import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import type { ProviderMode, SignatureCertificate } from '../integration-hub';

export const DOCUMENT_KINDS = [
  'loan_agreement',
  'disclosure_statement',
  'promissory_note',
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

@Entity('agreements')
@Unique('UQ_agreements_tenant_application', ['tenantId', 'applicationId'])
@Check(
  'CHK_agreements_signature',
  `(signed_at IS NULL AND certificate IS NULL) OR (signed_at IS NOT NULL AND certificate IS NOT NULL AND envelope_id IS NOT NULL)`,
)
export class Agreement {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId!: string;

  @Column({ name: 'customer_ref', type: 'text' })
  customerRef!: string;

  @Column({ name: 'envelope_id', type: 'text', nullable: true })
  envelopeId!: string | null;

  @Column({ name: 'signed_at', type: 'timestamptz', nullable: true })
  signedAt!: Date | null;

  @Column({ type: 'jsonb', nullable: true })
  certificate!: SignatureCertificate | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

// Rows never change: the loan_documents_immutable trigger refuses UPDATE and DELETE (LND-DOC-006).
@Entity('loan_documents')
@Unique('UQ_loan_documents_tenant_agreement_kind', ['tenantId', 'agreementId', 'kind'])
@Check(
  'CHK_loan_documents_kind',
  `kind IN ('loan_agreement','disclosure_statement','promissory_note')`,
)
@Check('CHK_loan_documents_provider_mode', `provider_mode IN ('simulated','sandbox','live')`)
@Check('CHK_loan_documents_sha256', `sha256 ~ '^[0-9a-f]{64}$'`)
export class LoanDocument {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'agreement_id', type: 'uuid' })
  agreementId!: string;

  @ManyToOne(() => Agreement)
  @JoinColumn({ name: 'agreement_id' })
  agreement?: Agreement;

  @Column({ type: 'text' })
  kind!: DocumentKind;

  @Column({ type: 'text' })
  name!: string;

  @Column({ name: 'template_version', type: 'text' })
  templateVersion!: string;

  @Column({ type: 'text' })
  content!: string;

  @Column({ type: 'char', length: 64 })
  sha256!: string;

  @Column({ name: 'provider_mode', type: 'text' })
  providerMode!: ProviderMode;

  @CreateDateColumn({ name: 'generated_at', type: 'timestamptz' })
  generatedAt!: Date;
}
