import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddApprovalAuthority1795932957034 implements MigrationInterface {
  name = 'AddApprovalAuthority1795932957034';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "case_recommendations" ADD "approval_action" text`);
    await queryRunner.query(`ALTER TABLE "case_recommendations" ADD "decided_by_user_id" uuid`);
    await queryRunner.query(`ALTER TABLE "case_recommendations" ADD "decided_by_name" text`);
    await queryRunner.query(
      `ALTER TABLE "case_recommendations" ADD "decided_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(`ALTER TABLE "staff_users" ADD "approval_limit" numeric(18,2)`);
    await queryRunner.query(`ALTER TABLE "staff_users" ADD "approval_grades" text array`);
    await queryRunner.query(
      `ALTER TABLE "case_recommendations" ADD CONSTRAINT "CHK_case_recommendations_decided" CHECK ((approval_action IS NULL) = (decided_by_user_id IS NULL) AND (approval_action IS NULL) = (decided_by_name IS NULL) AND (approval_action IS NULL) = (decided_at IS NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "case_recommendations" ADD CONSTRAINT "CHK_case_recommendations_approval_action" CHECK (approval_action IS NULL OR approval_action IN ('approve','return'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "staff_users" ADD CONSTRAINT "CHK_staff_users_approval" CHECK ((approval_limit IS NULL) = (approval_grades IS NULL) AND (approval_limit IS NULL OR (approval_limit >= 0 AND cardinality(approval_grades) > 0 AND approval_grades <@ ARRAY['A','B','C','D','E']::text[])))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "staff_users" DROP CONSTRAINT "CHK_staff_users_approval"`);
    await queryRunner.query(
      `ALTER TABLE "case_recommendations" DROP CONSTRAINT "CHK_case_recommendations_approval_action"`,
    );
    await queryRunner.query(
      `ALTER TABLE "case_recommendations" DROP CONSTRAINT "CHK_case_recommendations_decided"`,
    );
    await queryRunner.query(`ALTER TABLE "staff_users" DROP COLUMN "approval_grades"`);
    await queryRunner.query(`ALTER TABLE "staff_users" DROP COLUMN "approval_limit"`);
    await queryRunner.query(`ALTER TABLE "case_recommendations" DROP COLUMN "decided_at"`);
    await queryRunner.query(`ALTER TABLE "case_recommendations" DROP COLUMN "decided_by_name"`);
    await queryRunner.query(`ALTER TABLE "case_recommendations" DROP COLUMN "decided_by_user_id"`);
    await queryRunner.query(`ALTER TABLE "case_recommendations" DROP COLUMN "approval_action"`);
  }
}
