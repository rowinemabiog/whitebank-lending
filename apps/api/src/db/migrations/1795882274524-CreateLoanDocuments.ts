import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateLoanDocuments1795882274524 implements MigrationInterface {
  name = 'CreateLoanDocuments1795882274524';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "agreements" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "application_id" uuid NOT NULL, "customer_ref" text NOT NULL, "envelope_id" text, "signed_at" TIMESTAMP WITH TIME ZONE, "certificate" jsonb, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_agreements_tenant_application" UNIQUE ("tenant_id", "application_id"), CONSTRAINT "CHK_agreements_signature" CHECK ((signed_at IS NULL AND certificate IS NULL) OR (signed_at IS NOT NULL AND certificate IS NOT NULL AND envelope_id IS NOT NULL)), CONSTRAINT "PK_01532f6c999d44c776e3d1fa4c8" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "loan_documents" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "agreement_id" uuid NOT NULL, "kind" text NOT NULL, "name" text NOT NULL, "template_version" text NOT NULL, "content" text NOT NULL, "sha256" character(64) NOT NULL, "provider_mode" text NOT NULL, "generated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_loan_documents_tenant_agreement_kind" UNIQUE ("tenant_id", "agreement_id", "kind"), CONSTRAINT "CHK_loan_documents_sha256" CHECK (sha256 ~ '^[0-9a-f]{64}$'), CONSTRAINT "CHK_loan_documents_provider_mode" CHECK (provider_mode IN ('simulated','sandbox','live')), CONSTRAINT "CHK_loan_documents_kind" CHECK (kind IN ('loan_agreement','disclosure_statement','promissory_note')), CONSTRAINT "PK_10ce89ea05668cea82900f60e7a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "loan_documents" ADD CONSTRAINT "FK_0a060d1fc1462f4277ada68d569" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `CREATE FUNCTION "loan_documents_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'loan documents are immutable'; END $$`,
    );
    await queryRunner.query(
      `CREATE TRIGGER "loan_documents_immutable" BEFORE UPDATE OR DELETE ON "loan_documents" FOR EACH ROW EXECUTE FUNCTION "loan_documents_immutable"()`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER "loan_documents_immutable" ON "loan_documents"`);
    await queryRunner.query(`DROP FUNCTION "loan_documents_immutable"()`);
    await queryRunner.query(
      `ALTER TABLE "loan_documents" DROP CONSTRAINT "FK_0a060d1fc1462f4277ada68d569"`,
    );
    await queryRunner.query(`DROP TABLE "loan_documents"`);
    await queryRunner.query(`DROP TABLE "agreements"`);
  }
}
