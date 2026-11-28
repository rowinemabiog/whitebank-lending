import { MigrationInterface, QueryRunner } from 'typeorm';

// Synthetic Phase 1 tenant (matches TENANT_ID in .env.example).
const TENANT_ID = '00000000-0000-4000-8000-000000000001';

// Nationwide regular holidays and special non-working days: Proc. 1006, 1189 and 1264 (2026),
// Proc. 1427 (2027). The 2027 Eid'l Fitr and Eid'l Adha are not proclaimed yet; a later migration adds them.
const HOLIDAYS: [string, string][] = [
  ['2026-01-01', "New Year's Day"],
  ['2026-02-17', 'Chinese New Year'],
  ['2026-03-20', "Eid'l Fitr"],
  ['2026-04-02', 'Maundy Thursday'],
  ['2026-04-03', 'Good Friday'],
  ['2026-04-04', 'Black Saturday'],
  ['2026-04-09', 'Araw ng Kagitingan'],
  ['2026-05-01', 'Labor Day'],
  ['2026-05-27', "Eid'l Adha"],
  ['2026-06-12', 'Independence Day'],
  ['2026-08-21', 'Ninoy Aquino Day'],
  ['2026-08-31', 'National Heroes Day'],
  ['2026-11-01', "All Saints' Day"],
  ['2026-11-02', "All Souls' Day"],
  ['2026-11-30', 'Bonifacio Day'],
  ['2026-12-08', 'Immaculate Conception'],
  ['2026-12-24', 'Christmas Eve'],
  ['2026-12-25', 'Christmas Day'],
  ['2026-12-30', 'Rizal Day'],
  ['2026-12-31', 'Last Day of the Year'],
  ['2027-01-01', "New Year's Day"],
  ['2027-02-06', 'Chinese New Year'],
  ['2027-03-25', 'Maundy Thursday'],
  ['2027-03-26', 'Good Friday'],
  ['2027-03-27', 'Black Saturday'],
  ['2027-04-09', 'Araw ng Kagitingan'],
  ['2027-05-01', 'Labor Day'],
  ['2027-06-12', 'Independence Day'],
  ['2027-08-21', 'Ninoy Aquino Day'],
  ['2027-08-30', 'National Heroes Day'],
  ['2027-11-01', "All Saints' Day"],
  ['2027-11-02', "All Souls' Day"],
  ['2027-11-30', 'Bonifacio Day'],
  ['2027-12-08', 'Immaculate Conception'],
  ['2027-12-24', 'Christmas Eve'],
  ['2027-12-25', 'Christmas Day'],
  ['2027-12-30', 'Rizal Day'],
  ['2027-12-31', 'Last Day of the Year'],
];

export class SeedPhilippineHolidays2026And20271795844139996 implements MigrationInterface {
  name = 'SeedPhilippineHolidays2026And20271795844139996';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [date, name] of HOLIDAYS)
      await queryRunner.query('INSERT INTO holidays (tenant_id, date, name) VALUES ($1, $2, $3)', [
        TENANT_ID,
        date,
        name,
      ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DELETE FROM holidays WHERE tenant_id = $1 AND date = ANY($2::date[])',
      [TENANT_ID, HOLIDAYS.map(([date]) => date)],
    );
  }
}
