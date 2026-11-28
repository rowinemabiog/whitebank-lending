import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBookings1795885660925 implements MigrationInterface {
  name = 'CreateBookings1795885660925';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "bookings" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "application_id" uuid NOT NULL, "idempotency_key" text NOT NULL, "maker_user_id" uuid NOT NULL, "maker_name" text NOT NULL, "submitted_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_bookings_tenant_application" UNIQUE ("tenant_id", "application_id"), CONSTRAINT "CHK_bookings_idempotency_key" CHECK (idempotency_key ~ '^[A-Za-z0-9_-]{1,64}$'), CONSTRAINT "PK_bee6805982cc1e248e94ce94957" PRIMARY KEY ("id"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "bookings"`);
  }
}
