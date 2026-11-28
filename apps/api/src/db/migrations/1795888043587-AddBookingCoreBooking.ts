import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBookingCoreBooking1795888043587 implements MigrationInterface {
  name = 'AddBookingCoreBooking1795888043587';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "bookings" ADD "checker_user_id" uuid`);
    await queryRunner.query(`ALTER TABLE "bookings" ADD "checker_name" text`);
    await queryRunner.query(`ALTER TABLE "bookings" ADD "core_loan_reference" text`);
    await queryRunner.query(`ALTER TABLE "bookings" ADD "disbursement_reference" text`);
    await queryRunner.query(`ALTER TABLE "bookings" ADD "provider_mode" text`);
    await queryRunner.query(`ALTER TABLE "bookings" ADD "booked_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(
      `ALTER TABLE "bookings" ADD CONSTRAINT "CHK_bookings_booked" CHECK ((booked_at IS NULL AND checker_user_id IS NULL AND checker_name IS NULL AND core_loan_reference IS NULL AND disbursement_reference IS NULL AND provider_mode IS NULL) OR (booked_at IS NOT NULL AND checker_user_id IS NOT NULL AND checker_name IS NOT NULL AND core_loan_reference IS NOT NULL AND disbursement_reference IS NOT NULL AND provider_mode IS NOT NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" ADD CONSTRAINT "CHK_bookings_provider_mode" CHECK (provider_mode IN ('simulated','sandbox','live'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "bookings" DROP CONSTRAINT "CHK_bookings_provider_mode"`);
    await queryRunner.query(`ALTER TABLE "bookings" DROP CONSTRAINT "CHK_bookings_booked"`);
    await queryRunner.query(`ALTER TABLE "bookings" DROP COLUMN "booked_at"`);
    await queryRunner.query(`ALTER TABLE "bookings" DROP COLUMN "provider_mode"`);
    await queryRunner.query(`ALTER TABLE "bookings" DROP COLUMN "disbursement_reference"`);
    await queryRunner.query(`ALTER TABLE "bookings" DROP COLUMN "core_loan_reference"`);
    await queryRunner.query(`ALTER TABLE "bookings" DROP COLUMN "checker_name"`);
    await queryRunner.query(`ALTER TABLE "bookings" DROP COLUMN "checker_user_id"`);
  }
}
