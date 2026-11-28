import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateStaffIdentity1795860328382 implements MigrationInterface {
  name = 'CreateStaffIdentity1795860328382';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "staff_users" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "username" text NOT NULL, "display_name" text NOT NULL, "title" text NOT NULL, "unit" text NOT NULL, "roles" text array NOT NULL, CONSTRAINT "UQ_975b4ddfa7b30b64ac26cefbad0" UNIQUE ("username"), CONSTRAINT "CHK_staff_users_roles" CHECK (cardinality(roles) > 0 AND roles <@ ARRAY['branch','officer','approver','ops','opssup','collections','risk','compliance','admin']::text[]), CONSTRAINT "PK_c6b167335377df69f7910c2c75e" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "staff_sessions" ("token_hash" text NOT NULL, "tenant_id" uuid NOT NULL, "staff_user_id" uuid NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_c435ca5b3c71d72635df8d4119d" PRIMARY KEY ("token_hash"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "staff_sessions" ADD CONSTRAINT "FK_199a7293515c7cc6b4748367d1f" FOREIGN KEY ("staff_user_id") REFERENCES "staff_users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "staff_sessions" DROP CONSTRAINT "FK_199a7293515c7cc6b4748367d1f"`,
    );
    await queryRunner.query(`DROP TABLE "staff_sessions"`);
    await queryRunner.query(`DROP TABLE "staff_users"`);
  }
}
