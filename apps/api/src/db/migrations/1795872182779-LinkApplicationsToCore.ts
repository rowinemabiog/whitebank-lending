import { MigrationInterface, QueryRunner } from 'typeorm';

export class LinkApplicationsToCore1795872182779 implements MigrationInterface {
  name = 'LinkApplicationsToCore1795872182779';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "applications" ADD "core_customer_id" text`);
    await queryRunner.query(`ALTER TABLE "applications" ADD "core_kyc_status" text`);
    await queryRunner.query(`ALTER TABLE "applications" ADD "core_provider_mode" text`);
    await queryRunner.query(
      `ALTER TABLE "applications" ADD "fields_from_core" text array NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "CHK_applications_core_link" CHECK ((core_customer_id IS NULL) = (core_kyc_status IS NULL) AND (core_customer_id IS NULL) = (core_provider_mode IS NULL) AND (core_customer_id IS NOT NULL OR fields_from_core = '{}'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "CHK_applications_fields_from_core" CHECK (fields_from_core <@ ARRAY['fullName','birthDate','disbursementAccountRef']::text[])`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "CHK_applications_core_provider_mode" CHECK (core_provider_mode IN ('simulated','sandbox','live'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "CHK_applications_core_kyc_status" CHECK (core_kyc_status IN ('verified','expired','none'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "CHK_applications_core_kyc_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "CHK_applications_core_provider_mode"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "CHK_applications_fields_from_core"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "CHK_applications_core_link"`,
    );
    await queryRunner.query(`ALTER TABLE "applications" DROP COLUMN "fields_from_core"`);
    await queryRunner.query(`ALTER TABLE "applications" DROP COLUMN "core_provider_mode"`);
    await queryRunner.query(`ALTER TABLE "applications" DROP COLUMN "core_kyc_status"`);
    await queryRunner.query(`ALTER TABLE "applications" DROP COLUMN "core_customer_id"`);
  }
}
