import { MigrationInterface, QueryRunner } from 'typeorm';

export class AllowDeclineApprovalAction1795971589538 implements MigrationInterface {
  name = 'AllowDeclineApprovalAction1795971589538';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "case_recommendations" DROP CONSTRAINT "CHK_case_recommendations_approval_action"`,
    );
    await queryRunner.query(
      `ALTER TABLE "case_recommendations" ADD CONSTRAINT "CHK_case_recommendations_approval_action" CHECK (approval_action IS NULL OR approval_action IN ('approve','return','decline'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "case_recommendations" DROP CONSTRAINT "CHK_case_recommendations_approval_action"`,
    );
    await queryRunner.query(
      `ALTER TABLE "case_recommendations" ADD CONSTRAINT "CHK_case_recommendations_approval_action" CHECK (approval_action IS NULL OR approval_action IN ('approve','return'))`,
    );
  }
}
