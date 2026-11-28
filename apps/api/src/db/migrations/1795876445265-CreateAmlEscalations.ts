import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAmlEscalations1795876445265 implements MigrationInterface {
  name = 'CreateAmlEscalations1795876445265';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "aml_escalations" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "application_id" uuid NOT NULL, "screening_result_id" uuid NOT NULL, "display_name" text NOT NULL, "list_type" text NOT NULL, "matches" jsonb NOT NULL, "status" text NOT NULL, "opened_at" TIMESTAMP WITH TIME ZONE NOT NULL, "reviewed_by_user_id" uuid, "reviewed_by" text, "reviewed_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_aml_escalations_tenant_screening" UNIQUE ("tenant_id", "screening_result_id"), CONSTRAINT "CHK_aml_escalations_review" CHECK ((status = 'open') = (reviewed_at IS NULL AND reviewed_by IS NULL AND reviewed_by_user_id IS NULL)), CONSTRAINT "CHK_aml_escalations_status" CHECK (status IN ('open','exported')), CONSTRAINT "CHK_aml_escalations_list_type" CHECK (list_type IN ('sanctions','pep','watchlist')), CONSTRAINT "PK_78f72f3897c45c6c77aa18be2fd" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_aml_escalations_tenant_opened" ON "aml_escalations" ("tenant_id", "opened_at") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_aml_escalations_tenant_opened"`);
    await queryRunner.query(`DROP TABLE "aml_escalations"`);
  }
}
