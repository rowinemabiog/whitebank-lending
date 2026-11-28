import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateHolidays1795844120880 implements MigrationInterface {
  name = 'CreateHolidays1795844120880';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "holidays" ("tenant_id" uuid NOT NULL, "date" date NOT NULL, "name" text NOT NULL, CONSTRAINT "PK_11136d791c6d5c4ff81a725f5e4" PRIMARY KEY ("tenant_id", "date"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "holidays"`);
  }
}
