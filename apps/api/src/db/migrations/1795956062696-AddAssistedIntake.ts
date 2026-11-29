import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAssistedIntake1795956062696 implements MigrationInterface {
  name = 'AddAssistedIntake1795956062696';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "applications" ADD "purpose" text`);
    await queryRunner.query(`ALTER TABLE "applications" ADD "assisted_by_user_id" uuid`);
    await queryRunner.query(`ALTER TABLE "applications" ADD "assisted_by_name" text`);
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "CHK_applications_assisted_by" CHECK ((assisted_by_user_id IS NULL) = (assisted_by_name IS NULL) AND (assisted_by_user_id IS NULL OR channel = 'branch'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "CHK_applications_purpose" CHECK (purpose IS NULL OR char_length(purpose) BETWEEN 1 AND 200)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "CHK_applications_purpose"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "CHK_applications_assisted_by"`,
    );
    await queryRunner.query(`ALTER TABLE "applications" DROP COLUMN "assisted_by_name"`);
    await queryRunner.query(`ALTER TABLE "applications" DROP COLUMN "assisted_by_user_id"`);
    await queryRunner.query(`ALTER TABLE "applications" DROP COLUMN "purpose"`);
  }
}
