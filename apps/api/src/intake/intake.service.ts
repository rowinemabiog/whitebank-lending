import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { EventBus } from '../common/events';
import { formatMoney, type Decimal } from '../common/money';
import { CoreBankingClient, type KycStatus, type ProviderMode } from '../integration-hub';
import { ProductsService } from '../products';
import {
  Application,
  CORE_FIELDS,
  ConsentRecord,
  type ApplicationChannel,
  type CoreField,
} from './application.entity';

export const CONSENT_TYPES = ['credit_check', 'data_processing', 'terms'] as const;
export type ConsentType = (typeof CONSENT_TYPES)[number];

export interface SubmitApplicationInput {
  productCode: string;
  amount: Decimal;
  tenorMonths: number;
  declaredMonthlyIncome: Decimal;
  fullName: string;
  birthDate: string; // YYYY-MM-DD
  disbursementAccountRef: string;
  channel: 'mobile' | 'web' | 'branch';
  consents: { type: ConsentType; termsVersion: string }[];
  /** An existing customer's core CIF (LND-INT-002). */
  cif?: string;
  purpose?: string;
  /** The staff user who submitted on the customer's behalf (LND-INT-005). */
  assistedBy?: { userId: string; displayName: string };
}

export interface ApplicationRecord {
  id: string;
  tenantId: string;
  customerRef: string;
  productCode: string;
  productVersion: number;
  amount: Decimal;
  tenorMonths: number;
  declaredMonthlyIncome: Decimal;
  fullName: string;
  birthDate: string;
  disbursementAccountRef: string;
  channel: ApplicationChannel;
  coreCustomerId: string | null;
  coreKycStatus: KycStatus | null;
  coreProviderMode: ProviderMode | null;
  fieldsFromCore: CoreField[];
  purpose: string | null;
  submittedAt: Date;
  consents: {
    type: ConsentType;
    termsVersion: string;
    channel: ApplicationChannel;
    recordedAt: Date;
  }[];
}

const reject = (detail: string) => new UnprocessableEntityException(detail);

/**
 * Application intake (LND-INT-001) with explicit consent capture (LND-INT-006, LND-CMP-001)
 * and the link to an existing customer's core record (LND-INT-002).
 */
@Injectable()
export class IntakeService {
  constructor(
    private readonly db: DataSource,
    @InjectRepository(Application) private readonly applications: Repository<Application>,
    private readonly products: ProductsService,
    private readonly events: EventBus,
    private readonly core: CoreBankingClient,
  ) {}

  async submit(
    tenantId: string,
    customerRef: string,
    input: SubmitApplicationInput,
  ): Promise<ApplicationRecord> {
    const missing = CONSENT_TYPES.filter((t) => !input.consents.some((c) => c.type === t));
    if (missing.length) throw reject(`Missing consents: ${missing.join(', ')}`);

    const product = await this.products.getPublished(tenantId, input.productCode);
    if (!product) throw reject(`productCode ${input.productCode} is not an available product`);
    if (!input.declaredMonthlyIncome.gt(0))
      throw reject('declaredMonthlyIncome must be greater than 0');
    if (input.amount.lt(product.minAmount) || input.amount.gt(product.maxAmount))
      throw reject(
        `amount must be from ${formatMoney(product.minAmount)} to ${formatMoney(product.maxAmount)}`,
      );
    if (input.tenorMonths < product.minTenorMonths || input.tenorMonths > product.maxTenorMonths)
      throw reject(
        `tenorMonths must be from ${product.minTenorMonths} to ${product.maxTenorMonths}`,
      );

    let coreLink: Pick<
      Application,
      'coreCustomerId' | 'coreKycStatus' | 'coreProviderMode' | 'fieldsFromCore'
    > = { coreCustomerId: null, coreKycStatus: null, coreProviderMode: null, fieldsFromCore: [] };
    if (input.cif) {
      const customer = await this.core.getCustomer(input.cif);
      if (!customer) throw reject(`cif ${input.cif} is not a known core customer`);
      const fromCore: Record<CoreField, boolean> = {
        fullName: input.fullName === customer.fullName,
        birthDate: input.birthDate === customer.birthDate,
        disbursementAccountRef: customer.depositAccounts.some(
          (a) => a.accountRef === input.disbursementAccountRef,
        ),
      };
      coreLink = {
        coreCustomerId: customer.cif,
        coreKycStatus: customer.kycStatus,
        coreProviderMode: customer.providerMode,
        fieldsFromCore: CORE_FIELDS.filter((f) => fromCore[f]),
      };
    }

    const id = await this.db.transaction(async (tx) => {
      const { identifiers } = await tx.getRepository(Application).insert({
        tenantId,
        customerRef,
        productCode: product.code,
        productVersion: product.version,
        amount: input.amount,
        tenorMonths: input.tenorMonths,
        declaredMonthlyIncome: input.declaredMonthlyIncome,
        fullName: input.fullName,
        birthDate: input.birthDate,
        disbursementAccountRef: input.disbursementAccountRef,
        channel: input.channel,
        purpose: input.purpose ?? null,
        assistedByUserId: input.assistedBy?.userId ?? null,
        assistedByName: input.assistedBy?.displayName ?? null,
        ...coreLink,
      });
      const applicationId = identifiers[0].id as string;
      await tx.getRepository(ConsentRecord).insert(
        input.consents.map((c) => ({
          tenantId,
          applicationId,
          customerRef,
          type: c.type,
          termsVersion: c.termsVersion,
          channel: input.channel,
        })),
      );
      return applicationId;
    });

    // After commit (ADR-0005 R2), from memory, so a failed re-read cannot drop the event.
    this.events.publish('ApplicationSubmitted', tenantId, {
      applicationId: id,
      productCode: product.code,
      productVersion: product.version,
      amount: input.amount,
      tenorMonths: input.tenorMonths,
      declaredMonthlyIncome: input.declaredMonthlyIncome,
      applicantReference: customerRef,
      displayName: input.fullName,
      birthDate: input.birthDate,
      channel: input.channel,
      assistedByName: input.assistedBy?.displayName,
    });
    return (await this.get(tenantId, id))!;
  }

  /** The tenant's application with its consents, or null. Not scoped to a borrower. */
  async get(tenantId: string, id: string): Promise<ApplicationRecord | null> {
    const row = await this.applications.findOne({
      where: { tenantId, id },
      relations: { consents: true },
      order: { consents: { type: 'ASC' } },
    });
    if (!row) return null;
    const { consents = [], ...application } = row;
    return {
      ...application,
      consents: consents.map((c) => ({
        type: c.type as ConsentType,
        termsVersion: c.termsVersion,
        channel: c.channel,
        recordedAt: c.recordedAt,
      })),
    };
  }
}
