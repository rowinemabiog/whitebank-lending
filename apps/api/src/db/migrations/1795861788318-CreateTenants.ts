import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTenants1795861788318 implements MigrationInterface {
  name = 'CreateTenants1795861788318';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "tenants" ("tenant_id" uuid NOT NULL, "name" text NOT NULL, CONSTRAINT "PK_2bc5fb666b382723700bb4c1e76" PRIMARY KEY ("tenant_id"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "tenants"`);
  }
}
