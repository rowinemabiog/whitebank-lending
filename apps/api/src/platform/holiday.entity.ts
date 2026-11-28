import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('holidays')
export class Holiday {
  @PrimaryColumn({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @PrimaryColumn({ type: 'date' })
  date!: string;

  @Column({ type: 'text' })
  name!: string;
}
