import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDecisioning1795873174153 implements MigrationInterface {
  name = 'CreateDecisioning1795873174153';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "rule_sets" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "product_code" text NOT NULL, "version" integer NOT NULL, "parameters" jsonb NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_rule_sets_tenant_product_version" UNIQUE ("tenant_id", "product_code", "version"), CONSTRAINT "CHK_rule_sets_version" CHECK (version >= 1), CONSTRAINT "PK_5fe503c220e68f5cd03bf887677" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "decision_records" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "application_id" uuid NOT NULL, "product_code" text NOT NULL, "product_version" integer NOT NULL, "rule_set_version" integer, "model_version" text, "outcome" text NOT NULL, "rules_outcome" text, "score" integer, "grade" text, "probability_of_default" numeric(6,3), "facts" jsonb NOT NULL, "checks" jsonb NOT NULL, "rule_results" jsonb NOT NULL, "triggers" jsonb NOT NULL, "score_reasons" jsonb NOT NULL, "borrower_reason_codes" jsonb NOT NULL, "decided_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_decision_records_tenant_application" UNIQUE ("tenant_id", "application_id"), CONSTRAINT "CHK_decision_records_rules_outcome" CHECK (rules_outcome IS NULL OR rules_outcome IN ('approved','referred','declined')), CONSTRAINT "CHK_decision_records_outcome" CHECK (outcome IN ('approved','referred','declined')), CONSTRAINT "PK_5c4228e4d0688e350f0b43858e9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE FUNCTION "decision_records_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'decision records are immutable'; END $$`,
    );
    await queryRunner.query(
      `CREATE TRIGGER "decision_records_immutable" BEFORE UPDATE OR DELETE ON "decision_records" FOR EACH ROW EXECUTE FUNCTION "decision_records_immutable"()`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER "decision_records_immutable" ON "decision_records"`);
    await queryRunner.query(`DROP FUNCTION "decision_records_immutable"()`);
    await queryRunner.query(`DROP TABLE "decision_records"`);
    await queryRunner.query(`DROP TABLE "rule_sets"`);
  }
}
