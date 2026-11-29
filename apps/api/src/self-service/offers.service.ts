import {
  BeforeApplicationShutdown,
  Injectable,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, In, IsNull, Not } from 'typeorm';
import { EventBus, type LoanTerms } from '../common/events';
import type { Decimal } from '../common/money';
import { IntakeService } from '../intake';
import { CoreBankingClient, type ProviderMode } from '../integration-hub';
import { ProductsService } from '../products';
import { Offer, type AcceptanceChannel } from './offer.entity';

export const DISCLOSURE_VERSION = 'TIL-PH-2026.1';

export type QuotedOffer = Offer & {
  providerMode: ProviderMode;
  installment: Decimal;
  totalInterest: Decimal;
  totalRepayable: Decimal;
  eir: Decimal;
};

export interface AcceptInput {
  acknowledged?: boolean;
  disclosureVersion: string;
  channel: AcceptanceChannel;
}

@Injectable()
export class OffersService implements OnModuleInit, BeforeApplicationShutdown {
  private readonly running = new Set<Promise<void>>();

  constructor(
    private readonly bus: EventBus,
    private readonly db: DataSource,
    private readonly intake: IntakeService,
    private readonly products: ProductsService,
    private readonly core: CoreBankingClient,
  ) {}

  onModuleInit(): void {
    const track = (run: Promise<void>) => {
      this.running.add(run);
      const done = () => this.running.delete(run);
      run.then(done, done);
      return run;
    };
    this.bus.on('DecisionMade', 'self-service.offers', ({ tenantId, payload: p }) =>
      track(
        p.outcome === 'approved' && p.recommendedTerms
          ? this.offer(tenantId, p.applicationId, p.recommendedTerms)
          : Promise.resolve(),
      ),
    );
    this.bus.on('CaseApproved', 'self-service.offers', ({ tenantId, payload: p }) =>
      track(this.offer(tenantId, p.applicationId, p.approvedTerms)),
    );
  }

  // In-flight offers finish before TypeORM closes the connection (onApplicationShutdown).
  beforeApplicationShutdown(): Promise<unknown> {
    return Promise.allSettled(this.running);
  }

  async get(
    tenantId: string,
    customerRef: string,
    applicationId: string,
  ): Promise<QuotedOffer | null> {
    const offer = await this.db
      .getRepository(Offer)
      .findOneBy({ tenantId, customerRef, applicationId });
    return offer && this.quoteIfMissing(offer);
  }

  async acceptedTerms(
    tenantId: string,
    applicationIds: string[],
  ): Promise<Map<string, { amount: Decimal; tenorMonths: number }>> {
    if (!applicationIds.length) return new Map();
    const offers = await this.db.getRepository(Offer).find({
      select: { applicationId: true, amount: true, tenorMonths: true },
      where: { tenantId, applicationId: In(applicationIds), acceptedAt: Not(IsNull()) },
    });
    return new Map(
      offers.map((o) => [o.applicationId, { amount: o.amount, tenorMonths: o.tenorMonths }]),
    );
  }

  async accept(
    tenantId: string,
    customerRef: string,
    applicationId: string,
    input: AcceptInput,
  ): Promise<{ offer: QuotedOffer; created: boolean } | null> {
    const found = await this.get(tenantId, customerRef, applicationId);
    if (!found) return null;
    if (input.acknowledged !== true)
      throw new UnprocessableEntityException('The disclosure must be acknowledged');
    if (input.disclosureVersion !== found.disclosureVersion)
      throw new UnprocessableEntityException(`The disclosure shown is ${found.disclosureVersion}`);

    const { raw } = await this.db
      .createQueryBuilder()
      .update(Offer)
      .set({
        acceptedAt: () => 'now()',
        acceptanceChannel: input.channel,
        acceptedDisclosureVersion: input.disclosureVersion,
      })
      .where({ id: found.id, tenantId, acceptedAt: IsNull() })
      .returning('accepted_at')
      .execute();
    const acceptedAt = (raw as { accepted_at: Date }[])[0]?.accepted_at;
    if (!acceptedAt) {
      const stored = await this.db.getRepository(Offer).findOneByOrFail({ id: found.id, tenantId });
      const { acceptedAt, acceptanceChannel, acceptedDisclosureVersion } = stored;
      return {
        offer: { ...found, acceptedAt, acceptanceChannel, acceptedDisclosureVersion },
        created: false,
      };
    }

    const offer: QuotedOffer = {
      ...found,
      acceptedAt,
      acceptanceChannel: input.channel,
      acceptedDisclosureVersion: input.disclosureVersion,
    };
    this.bus.publish('OfferAccepted', tenantId, {
      applicationId,
      offerId: offer.id,
      acceptedTerms: {
        amount: offer.amount,
        tenorMonths: offer.tenorMonths,
        annualRate: offer.annualRate,
      },
    });
    return { offer, created: true };
  }

  private async offer(tenantId: string, applicationId: string, terms: LoanTerms): Promise<void> {
    const application = await this.intake.get(tenantId, applicationId);
    if (!application) return;
    const product = await this.products.getVersion(
      tenantId,
      application.productCode,
      application.productVersion,
    );
    if (!product) return;

    const { raw } = await this.db
      .createQueryBuilder()
      .insert()
      .into(Offer)
      .values({
        tenantId,
        applicationId,
        customerRef: application.customerRef,
        productCode: product.code,
        productVersion: product.version,
        coreProductCode: product.coreProductCode,
        amount: terms.amount,
        tenorMonths: terms.tenorMonths,
        annualRate: terms.annualRate,
        fee: product.fee,
        disclosureVersion: DISCLOSURE_VERSION,
      })
      .orIgnore()
      .returning('id')
      .execute();
    const id = (raw as { id: string }[])[0]?.id;
    if (!id) return;
    await this.quoteIfMissing(await this.db.getRepository(Offer).findOneByOrFail({ id, tenantId }));
  }

  private async quoteIfMissing(offer: Offer): Promise<QuotedOffer> {
    // CHK_offers_figures: a set provider mode means every figure is set.
    if (offer.providerMode) return offer as QuotedOffer;
    const q = await this.core.quote(
      offer.coreProductCode,
      offer.amount,
      offer.tenorMonths,
      offer.annualRate,
    );
    const figures = {
      providerMode: q.providerMode,
      installment: q.installment,
      totalInterest: q.totalInterest,
      totalRepayable: q.totalRepayable,
      eir: q.eir,
    };
    const { affected } = await this.db
      .getRepository(Offer)
      .update({ id: offer.id, tenantId: offer.tenantId, providerMode: IsNull() }, figures);
    if (affected) return { ...offer, ...figures };
    // A concurrent quote stored first; show what was stored, since that is what acceptance records.
    const stored = await this.db
      .getRepository(Offer)
      .findOneByOrFail({ id: offer.id, tenantId: offer.tenantId });
    return stored as QuotedOffer;
  }
}
