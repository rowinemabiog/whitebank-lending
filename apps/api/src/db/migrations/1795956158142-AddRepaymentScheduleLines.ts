import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRepaymentScheduleLines1795956158142 implements MigrationInterface {
  name = 'AddRepaymentScheduleLines1795956158142';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "repayment_schedule_lines" ("tenant_id" uuid NOT NULL, "booking_id" uuid NOT NULL, "number" integer NOT NULL, "due_date" date NOT NULL, "principal" numeric(18,2) NOT NULL, "interest" numeric(18,2) NOT NULL, "total" numeric(18,2) NOT NULL, CONSTRAINT "PK_f4c475ecf579a0d65077a6be953" PRIMARY KEY ("tenant_id", "booking_id", "number"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "repayment_schedule_lines" ADD CONSTRAINT "FK_352067ad71ecba2a02142e80b9c" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "repayment_schedule_lines" DROP CONSTRAINT "FK_352067ad71ecba2a02142e80b9c"`,
    );
    await queryRunner.query(`DROP TABLE "repayment_schedule_lines"`);
  }
}
