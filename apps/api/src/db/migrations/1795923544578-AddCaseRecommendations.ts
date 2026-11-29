import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCaseRecommendations1795923544578 implements MigrationInterface {
  name = 'AddCaseRecommendations1795923544578';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "case_recommendations" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "case_id" uuid NOT NULL, "decision" text NOT NULL, "amount" numeric(18,2), "tenor_months" integer, "reason_code" text, "rationale" text NOT NULL, "override" boolean NOT NULL, "ai_amount" numeric(18,2), "ai_tenor_months" integer, "recommended_by_user_id" uuid NOT NULL, "recommended_by_name" text NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_case_recommendations_ai_terms" CHECK ((ai_amount IS NULL) = (ai_tenor_months IS NULL)), CONSTRAINT "CHK_case_recommendations_terms" CHECK ((amount IS NULL) = (decision = 'decline') AND (tenor_months IS NULL) = (decision = 'decline')), CONSTRAINT "CHK_case_recommendations_reason_code" CHECK (reason_code IS NULL OR reason_code IN ('VERIFIED_INCOME','DEPOSIT_RELATIONSHIP','ADDITIONAL_DOCUMENTS','COLLATERAL_OR_GUARANTOR','POLICY_EXCEPTION','HIGHER_RISK')), CONSTRAINT "CHK_case_recommendations_decision" CHECK (decision IN ('approve','counter','decline')), CONSTRAINT "PK_b8169c55c02f8bb63a0c2b30557" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_case_recommendations_tenant_case_created" ON "case_recommendations" ("tenant_id", "case_id", "created_at") `,
    );
    await queryRunner.query(
      `ALTER TABLE "case_recommendations" ADD CONSTRAINT "FK_371021cc6fee28b5dc409feefb8" FOREIGN KEY ("case_id", "tenant_id") REFERENCES "cases"("id","tenant_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(`ALTER TABLE "cases" DROP CONSTRAINT "CHK_cases_stage"`);
    await queryRunner.query(
      `ALTER TABLE "cases" ADD CONSTRAINT "CHK_cases_stage" CHECK (stage IN ('submitted','review','approval','offer','declined','documentation','booking','pending_checker','disbursed'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "case_activity" DROP CONSTRAINT "CHK_case_activity_stage_before"`,
    );
    await queryRunner.query(
      `ALTER TABLE "case_activity" ADD CONSTRAINT "CHK_case_activity_stage_before" CHECK (stage_before IS NULL OR stage_before IN ('submitted','review','approval','offer','declined','documentation','booking','pending_checker','disbursed'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "case_activity" DROP CONSTRAINT "CHK_case_activity_stage_after"`,
    );
    await queryRunner.query(
      `ALTER TABLE "case_activity" ADD CONSTRAINT "CHK_case_activity_stage_after" CHECK (stage_after IN ('submitted','review','approval','offer','declined','documentation','booking','pending_checker','disbursed'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "case_recommendations" DROP CONSTRAINT "FK_371021cc6fee28b5dc409feefb8"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_case_recommendations_tenant_case_created"`);
    await queryRunner.query(`DROP TABLE "case_recommendations"`);
    await queryRunner.query(`ALTER TABLE "cases" DROP CONSTRAINT "CHK_cases_stage"`);
    await queryRunner.query(
      `ALTER TABLE "cases" ADD CONSTRAINT "CHK_cases_stage" CHECK (stage IN ('submitted','review','offer','declined','documentation','booking','pending_checker','disbursed'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "case_activity" DROP CONSTRAINT "CHK_case_activity_stage_before"`,
    );
    await queryRunner.query(
      `ALTER TABLE "case_activity" ADD CONSTRAINT "CHK_case_activity_stage_before" CHECK (stage_before IS NULL OR stage_before IN ('submitted','review','offer','declined','documentation','booking','pending_checker','disbursed'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "case_activity" DROP CONSTRAINT "CHK_case_activity_stage_after"`,
    );
    await queryRunner.query(
      `ALTER TABLE "case_activity" ADD CONSTRAINT "CHK_case_activity_stage_after" CHECK (stage_after IN ('submitted','review','offer','declined','documentation','booking','pending_checker','disbursed'))`,
    );
  }
}
