import {
  BeforeApplicationShutdown,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { EventBus, type DomainEvent } from '../common/events';
import type { StaffPrincipal } from '../platform';
import { AmlEscalation } from './aml-escalation.entity';

@Injectable()
export class AmlEscalationsService implements OnModuleInit, BeforeApplicationShutdown {
  private readonly running = new Set<Promise<void>>();

  constructor(
    private readonly bus: EventBus,
    private readonly db: DataSource,
  ) {}

  onModuleInit(): void {
    this.bus.on('ScreeningMatchFound', 'compliance.aml-escalations', (e) => {
      const run = this.open(e);
      this.running.add(run);
      const done = () => this.running.delete(run);
      run.then(done, done);
      return run;
    });
  }

  // In-flight inserts finish before TypeORM closes the connection (onApplicationShutdown).
  beforeApplicationShutdown(): Promise<unknown> {
    return Promise.allSettled(this.running);
  }

  private async open({ tenantId, occurredAt, payload: p }: DomainEvent<'ScreeningMatchFound'>) {
    await this.db
      .createQueryBuilder()
      .insert()
      .into(AmlEscalation)
      .values({
        tenantId,
        applicationId: p.applicationId,
        screeningResultId: p.screeningResultId,
        displayName: p.displayName,
        listType: p.listType,
        matches: p.matches.map(({ listName, summary }) => ({ listName, summary })),
        status: 'open',
        openedAt: occurredAt,
      })
      .orIgnore()
      .execute();
  }

  list(tenantId: string): Promise<AmlEscalation[]> {
    return this.db
      .getRepository(AmlEscalation)
      .find({ where: { tenantId }, order: { openedAt: 'DESC', id: 'ASC' } });
  }

  // One conditional update, so two concurrent reviews cannot both win.
  async review(staff: StaffPrincipal, id: string): Promise<AmlEscalation> {
    const repo = this.db.getRepository(AmlEscalation);
    const { affected } = await repo.update(
      { id, tenantId: staff.tenantId, status: 'open' },
      {
        status: 'exported',
        reviewedByUserId: staff.userId,
        reviewedBy: staff.displayName,
        reviewedAt: () => 'now()',
      },
    );
    if (affected) return repo.findOneByOrFail({ id, tenantId: staff.tenantId });
    if (await repo.existsBy({ id, tenantId: staff.tenantId }))
      throw new ConflictException('Escalation already reviewed');
    throw new NotFoundException('Escalation not found');
  }
}
