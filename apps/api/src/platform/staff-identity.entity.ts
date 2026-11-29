import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Decimal, numericTransformer } from '../common/money';

@Entity('staff_users')
@Check(
  'CHK_staff_users_approval',
  `(approval_limit IS NULL) = (approval_grades IS NULL) AND (approval_limit IS NULL OR (approval_limit >= 0 AND cardinality(approval_grades) > 0 AND approval_grades <@ ARRAY['A','B','C','D','E']::text[]))`,
)
@Check(
  'CHK_staff_users_roles',
  `cardinality(roles) > 0 AND roles <@ ARRAY['branch','officer','approver','ops','opssup','collections','risk','compliance','admin']::text[]`,
)
export class StaffUser {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'text', unique: true })
  username!: string;

  @Column({ name: 'display_name', type: 'text' })
  displayName!: string;

  @Column({ type: 'text' })
  title!: string;

  @Column({ type: 'text' })
  unit!: string;

  @Column({ type: 'text', array: true })
  roles!: string[];

  @Column({
    name: 'approval_limit',
    type: 'numeric',
    precision: 18,
    scale: 2,
    nullable: true,
    transformer: numericTransformer,
  })
  approvalLimit!: Decimal | null;

  @Column({ name: 'approval_grades', type: 'text', array: true, nullable: true })
  approvalGrades!: string[] | null;
}

@Entity('staff_sessions')
export class StaffSession {
  @PrimaryColumn({ name: 'token_hash', type: 'text' })
  tokenHash!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'staff_user_id', type: 'uuid' })
  staffUserId!: string;

  @ManyToOne(() => StaffUser, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'staff_user_id' })
  staffUser?: StaffUser;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
