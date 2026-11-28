import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateApplications1795870384107 implements MigrationInterface {
  name = 'CreateApplications1795870384107';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "applications" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "customer_ref" text NOT NULL, "product_code" text NOT NULL, "product_version" integer NOT NULL, "amount" numeric(18,2) NOT NULL, "tenor_months" integer NOT NULL, "declared_monthly_income" numeric(18,2) NOT NULL, "full_name" text NOT NULL, "birth_date" date NOT NULL, "disbursement_account_ref" text NOT NULL, "channel" text NOT NULL, "submitted_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_applications_id_tenant" UNIQUE ("id", "tenant_id"), CONSTRAINT "CHK_applications_tenor" CHECK (tenor_months >= 1), CONSTRAINT "CHK_applications_amounts" CHECK (amount > 0 AND declared_monthly_income > 0), CONSTRAINT "CHK_applications_channel" CHECK (channel IN ('mobile','web','branch','email_file')), CONSTRAINT "PK_938c0a27255637bde919591888f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "consent_records" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "application_id" uuid NOT NULL, "customer_ref" text NOT NULL, "type" text NOT NULL, "terms_version" text NOT NULL, "channel" text NOT NULL, "recorded_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_consent_records_application_type" UNIQUE ("application_id", "type"), CONSTRAINT "CHK_consent_records_channel" CHECK (channel IN ('mobile','web','branch','email_file')), CONSTRAINT "CHK_consent_records_type" CHECK (type IN ('credit_check','data_processing','terms')), CONSTRAINT "PK_030be152eaa44998166470b2ccc" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "consent_records" ADD CONSTRAINT "FK_b90a011a19d829d9875782f5acd" FOREIGN KEY ("application_id", "tenant_id") REFERENCES "applications"("id","tenant_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "consent_records" DROP CONSTRAINT "FK_b90a011a19d829d9875782f5acd"`,
    );
    await queryRunner.query(`DROP TABLE "consent_records"`);
    await queryRunner.query(`DROP TABLE "applications"`);
  }
}
