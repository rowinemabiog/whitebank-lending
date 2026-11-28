import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateChannelAccess1795868127207 implements MigrationInterface {
  name = 'CreateChannelAccess1795868127207';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "channel_clients" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenant_id" uuid NOT NULL, "client_id" text NOT NULL, "secret_hash" text NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_9ce7e5affda06dd2e32f51efb24" UNIQUE ("client_id"), CONSTRAINT "PK_298e198dec239b336380a7d6170" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "channel_tokens" ("token_hash" text NOT NULL, "tenant_id" uuid NOT NULL, "channel_client_id" uuid NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_daef69fbc8c3df9ab10aab6d226" PRIMARY KEY ("token_hash"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e1792b01792b7c024a2423113a" ON "channel_tokens" ("channel_client_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "channel_tokens" ADD CONSTRAINT "FK_e1792b01792b7c024a2423113a3" FOREIGN KEY ("channel_client_id") REFERENCES "channel_clients"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "channel_tokens" DROP CONSTRAINT "FK_e1792b01792b7c024a2423113a3"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_e1792b01792b7c024a2423113a"`);
    await queryRunner.query(`DROP TABLE "channel_tokens"`);
    await queryRunner.query(`DROP TABLE "channel_clients"`);
  }
}
