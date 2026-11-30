import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCaseOfferedTerms1796018154703 implements MigrationInterface {
  name = 'AddCaseOfferedTerms1796018154703';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cases" ADD "offered_amount" numeric(18,2)`);
    await queryRunner.query(`ALTER TABLE "cases" ADD "offered_tenor_months" integer`);
    await queryRunner.query(
      `ALTER TABLE "cases" ADD CONSTRAINT "CHK_cases_offered_terms" CHECK ((offered_amount IS NULL) = (offered_tenor_months IS NULL) AND (offered_tenor_months IS NULL OR offered_tenor_months >= 1))`,
    );
    await queryRunner.query(
      `UPDATE "cases" SET "offered_amount" = o."amount", "offered_tenor_months" = o."tenor_months" FROM "offers" o WHERE o."tenant_id" = "cases"."tenant_id" AND o."application_id" = "cases"."application_id"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cases" DROP CONSTRAINT "CHK_cases_offered_terms"`);
    await queryRunner.query(`ALTER TABLE "cases" DROP COLUMN "offered_tenor_months"`);
    await queryRunner.query(`ALTER TABLE "cases" DROP COLUMN "offered_amount"`);
  }
}
