import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDecisionRecommendedTerms1795875922003 implements MigrationInterface {
  name = 'AddDecisionRecommendedTerms1795875922003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "decision_records" ADD "recommended_amount" numeric(18,2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "decision_records" ADD "recommended_tenor_months" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "decision_records" ADD "recommended_annual_rate" numeric(9,6)`,
    );
    await queryRunner.query(
      `ALTER TABLE "decision_records" ADD CONSTRAINT "CHK_decision_records_recommended_terms" CHECK ((recommended_amount IS NULL) = (recommended_tenor_months IS NULL) AND (recommended_amount IS NULL) = (recommended_annual_rate IS NULL))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "decision_records" DROP CONSTRAINT "CHK_decision_records_recommended_terms"`,
    );
    await queryRunner.query(`ALTER TABLE "decision_records" DROP COLUMN "recommended_annual_rate"`);
    await queryRunner.query(
      `ALTER TABLE "decision_records" DROP COLUMN "recommended_tenor_months"`,
    );
    await queryRunner.query(`ALTER TABLE "decision_records" DROP COLUMN "recommended_amount"`);
  }
}
