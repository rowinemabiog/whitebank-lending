import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateStatementUploads1795929699426 implements MigrationInterface {
  name = 'CreateStatementUploads1795929699426';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "case_document_requests" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "case_id" uuid NOT NULL, "document_type" text NOT NULL, "status" text NOT NULL, "requested_by_user_id" uuid NOT NULL, "requested_by_name" text NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "fulfilled_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "CHK_case_document_requests_fulfilled" CHECK ((fulfilled_at IS NULL) = (status = 'open')), CONSTRAINT "CHK_case_document_requests_status" CHECK (status IN ('open','fulfilled')), CONSTRAINT "CHK_case_document_requests_type" CHECK (document_type IN ('bank_statements')), CONSTRAINT "PK_097b2b53197fb2635679db88dcc" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_case_document_requests_open" ON "case_document_requests" ("tenant_id", "case_id") WHERE status = 'open'`,
    );
    await queryRunner.query(
      `CREATE TABLE "application_documents" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "application_id" uuid NOT NULL, "request_id" uuid NOT NULL, "document_type" text NOT NULL, "name" text NOT NULL, "content_type" text NOT NULL, "size_bytes" integer NOT NULL, "sha256" character(64) NOT NULL, "content" bytea NOT NULL, "uploaded_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_application_documents_sha256" CHECK (sha256 ~ '^[0-9a-f]{64}$'), CONSTRAINT "CHK_application_documents_size" CHECK (size_bytes BETWEEN 1 AND 5242880), CONSTRAINT "CHK_application_documents_content_type" CHECK (content_type IN ('application/pdf','image/jpeg','image/png')), CONSTRAINT "CHK_application_documents_type" CHECK (document_type IN ('bank_statements')), CONSTRAINT "PK_592142aa992e003beadf1409e9e" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_application_documents_tenant_application" ON "application_documents" ("tenant_id", "application_id", "uploaded_at") `,
    );
    await queryRunner.query(
      `CREATE TABLE "statement_analyses" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "application_id" uuid NOT NULL, "request_id" uuid NOT NULL, "outcome" text NOT NULL, "provider_mode" text, "unavailable_reason" text, "average_monthly_salary_credit" numeric(18,2), "months_covered" integer, "months_with_salary_credit" integer, "recurring_obligations" jsonb, "average_daily_balance" numeric(18,2), "returned_items" integer, "analysed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_statement_analyses_figures" CHECK ((average_monthly_salary_credit IS NULL) = (outcome <> 'analysed') AND (months_covered IS NULL) = (outcome <> 'analysed')), CONSTRAINT "CHK_statement_analyses_mode" CHECK ((provider_mode IS NULL) = (outcome = 'unavailable') AND (unavailable_reason IS NULL) = (outcome <> 'unavailable')), CONSTRAINT "CHK_statement_analyses_outcome" CHECK (outcome IN ('analysed','no_analysis','unavailable')), CONSTRAINT "PK_3ffefd3a3027773582417700af0" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_statement_analyses_tenant_application" ON "statement_analyses" ("tenant_id", "application_id", "analysed_at") `,
    );
    await queryRunner.query(
      `ALTER TABLE "case_document_requests" ADD CONSTRAINT "FK_82910b28c8d668b77d5c4128bdc" FOREIGN KEY ("case_id", "tenant_id") REFERENCES "cases"("id","tenant_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "case_document_requests" DROP CONSTRAINT "FK_82910b28c8d668b77d5c4128bdc"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_statement_analyses_tenant_application"`);
    await queryRunner.query(`DROP TABLE "statement_analyses"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_application_documents_tenant_application"`);
    await queryRunner.query(`DROP TABLE "application_documents"`);
    await queryRunner.query(`DROP INDEX "public"."UQ_case_document_requests_open"`);
    await queryRunner.query(`DROP TABLE "case_document_requests"`);
  }
}
