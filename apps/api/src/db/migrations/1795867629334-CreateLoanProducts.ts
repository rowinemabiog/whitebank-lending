import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateLoanProducts1795867629334 implements MigrationInterface {
  name = 'CreateLoanProducts1795867629334';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "loan_products" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "code" text NOT NULL, "version" integer NOT NULL, "name" text NOT NULL, "core_product_code" text NOT NULL, "min_amount" numeric(18,2) NOT NULL, "max_amount" numeric(18,2) NOT NULL, "min_tenor_months" integer NOT NULL, "max_tenor_months" integer NOT NULL, "fee" numeric(18,2) NOT NULL, "auto_approval_limit" numeric(18,2) NOT NULL, "automation" text NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_loan_products_id_tenant" UNIQUE ("id", "tenant_id"), CONSTRAINT "UQ_loan_products_tenant_code_version" UNIQUE ("tenant_id", "code", "version"), CONSTRAINT "CHK_loan_products_fee_limit" CHECK (fee >= 0 AND auto_approval_limit >= 0), CONSTRAINT "CHK_loan_products_tenors" CHECK (min_tenor_months >= 1 AND min_tenor_months <= max_tenor_months AND max_tenor_months <= 360), CONSTRAINT "CHK_loan_products_amounts" CHECK (min_amount > 0 AND min_amount <= max_amount), CONSTRAINT "CHK_loan_products_automation" CHECK (automation IN ('off','shadow','live')), CONSTRAINT "PK_3524994d77fb59b9a76e589e7ef" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "loan_product_rates" ("product_id" uuid NOT NULL, "grade" text NOT NULL, "tenant_id" uuid NOT NULL, "annual_rate" numeric(9,6) NOT NULL, CONSTRAINT "CHK_loan_product_rates_rate" CHECK (annual_rate >= 0), CONSTRAINT "CHK_loan_product_rates_grade" CHECK (grade IN ('A','B','C','D','E')), CONSTRAINT "PK_0947652c48d5af48d543bd9d127" PRIMARY KEY ("product_id", "grade"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "loan_product_rates" ADD CONSTRAINT "FK_1919ff453deb16fb25a1d16de67" FOREIGN KEY ("product_id", "tenant_id") REFERENCES "loan_products"("id","tenant_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "loan_product_rates" DROP CONSTRAINT "FK_1919ff453deb16fb25a1d16de67"`,
    );
    await queryRunner.query(`DROP TABLE "loan_product_rates"`);
    await queryRunner.query(`DROP TABLE "loan_products"`);
  }
}
