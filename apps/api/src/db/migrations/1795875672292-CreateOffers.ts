import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateOffers1795875672292 implements MigrationInterface {
  name = 'CreateOffers1795875672292';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "offers" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "application_id" uuid NOT NULL, "customer_ref" text NOT NULL, "product_code" text NOT NULL, "product_version" integer NOT NULL, "core_product_code" text NOT NULL, "amount" numeric(18,2) NOT NULL, "tenor_months" integer NOT NULL, "annual_rate" numeric(9,6) NOT NULL, "fee" numeric(18,2) NOT NULL, "provider_mode" text, "installment" numeric(18,2), "total_interest" numeric(18,2), "total_repayable" numeric(18,2), "eir" numeric(9,2), "disclosure_version" text NOT NULL, "offered_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "accepted_at" TIMESTAMP WITH TIME ZONE, "acceptance_channel" text, "accepted_disclosure_version" text, CONSTRAINT "UQ_offers_tenant_application" UNIQUE ("tenant_id", "application_id"), CONSTRAINT "CHK_offers_acceptance" CHECK ((accepted_at IS NULL AND acceptance_channel IS NULL AND accepted_disclosure_version IS NULL) OR (accepted_at IS NOT NULL AND acceptance_channel IS NOT NULL AND accepted_disclosure_version IS NOT NULL AND installment IS NOT NULL)), CONSTRAINT "CHK_offers_figures" CHECK ((provider_mode IS NULL AND installment IS NULL AND total_interest IS NULL AND total_repayable IS NULL AND eir IS NULL) OR (provider_mode IS NOT NULL AND installment IS NOT NULL AND total_interest IS NOT NULL AND total_repayable IS NOT NULL AND eir IS NOT NULL)), CONSTRAINT "CHK_offers_acceptance_channel" CHECK (acceptance_channel IN ('mobile','web')), CONSTRAINT "CHK_offers_provider_mode" CHECK (provider_mode IN ('simulated','sandbox','live')), CONSTRAINT "CHK_offers_tenor" CHECK (tenor_months >= 1), CONSTRAINT "PK_4c88e956195bba85977da21b8f4" PRIMARY KEY ("id"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "offers"`);
  }
}
