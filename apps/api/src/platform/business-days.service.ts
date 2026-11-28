import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Holiday } from './holiday.entity';

@Injectable()
export class BusinessDaysService {
  constructor(
    @InjectRepository(Holiday) private readonly holidays: Repository<Holiday>,
    @Inject('TENANT_ID') private readonly tenantId: string,
  ) {}

  /** The `days`-th business day after `from`; with `days = 0`, `from` rolled forward to a business day. Dates are `YYYY-MM-DD`. */
  async addBusinessDays(from: string, days: number): Promise<string> {
    const year = Number(from.slice(0, 4));
    // ponytail: 365 business days span at most ~540 calendar days, so three calendar years always cover the walk.
    // Dates leave Postgres as text: node-postgres would parse `date` at local midnight and shift it on non-UTC hosts.
    const rows: { date: string }[] = await this.holidays.query(
      `SELECT to_char(date, 'YYYY-MM-DD') AS date FROM holidays
       WHERE tenant_id = $1 AND date >= make_date($2, 1, 1) AND date < make_date($2 + 3, 1, 1)`,
      [this.tenantId, year],
    );
    const holidays = new Set(rows.map((r) => r.date));
    const loadedYears = new Set(rows.map((r) => Number(r.date.slice(0, 4))));
    const requireCalendar = (y: number) => {
      if (!loadedYears.has(y))
        throw new UnprocessableEntityException(`Holiday calendar not loaded for ${y}`);
    };

    const day = new Date(`${from}T00:00:00Z`);
    const iso = () => day.toISOString().slice(0, 10);
    const isBusinessDay = () =>
      day.getUTCDay() !== 0 && day.getUTCDay() !== 6 && !holidays.has(iso());

    requireCalendar(year);
    if (days === 0 && isBusinessDay()) return from;
    for (let counted = 0; counted < Math.max(days, 1);) {
      day.setUTCDate(day.getUTCDate() + 1);
      if (day.getUTCMonth() === 0 && day.getUTCDate() === 1) requireCalendar(day.getUTCFullYear());
      if (isBusinessDay()) counted++;
    }
    return iso();
  }
}
