import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { Holiday } from '../src/platform/holiday.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';

// Each test signs in a user of a fresh random tenant and loads only the holidays its Scenario's GIVEN names.
describe('platform-business-days', () => {
  let app: INestApplication;
  let db: DataSource;
  let tenant: string;
  let otherTenant: string;
  let token: string;

  beforeEach(async () => {
    tenant = randomUUID();
    otherTenant = randomUUID();
    process.env.IDENTITY_MODE = 'simulated';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
    const username = `u-${randomUUID()}`;
    await db.getRepository(StaffUser).insert({
      tenantId: tenant,
      username,
      displayName: 'Synthetic user',
      title: 'Branch officer',
      unit: 'Synthetic branch',
      roles: ['branch'],
    });
    const signIn = await request(app.getHttpServer()).post('/v1/auth/sessions').send({ username });
    token = signIn.body.token;
  });

  afterEach(async () => {
    await db.getRepository(Holiday).delete([{ tenantId: tenant }, { tenantId: otherTenant }]);
    await db.getRepository(StaffUser).delete({ tenantId: tenant });
    await app.close();
  });

  const holiday = (tenantId: string, date: string) =>
    db.getRepository(Holiday).insert({ tenantId, date, name: 'Synthetic holiday' });

  const businessDay = (from?: string, days?: string | number) =>
    request(app.getHttpServer())
      .get('/v1/calendar/business-day')
      .auth(token, { type: 'bearer' })
      .query({ from, days });

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toMatchObject({ status });
  };

  it('Invalid date is rejected', async () => {
    await holiday(tenant, '2026-01-01');
    expectProblem(await businessDay('2026-02-30', 1), 400);
    expectProblem(await businessDay('2026-03-06T10:00:00+08:00', 1), 400);
    expectProblem(await businessDay(undefined, 1), 400);
  });

  it('Invalid days is rejected', async () => {
    await holiday(tenant, '2026-01-01');
    for (const days of ['-1', '366', '1.5', undefined])
      expectProblem(await businessDay('2026-03-06', days), 400);
  });

  const expectDate = async (res: Promise<request.Response>, date: string) => {
    const { status, body } = await res;
    expect({ status, body }).toEqual({ status: 200, body: { date } });
  };

  it('Weekend is skipped', async () => {
    await holiday(tenant, '2026-01-01');
    await expectDate(businessDay('2026-03-06', 1), '2026-03-09');
  });

  it('Holiday is skipped', async () => {
    await holiday(tenant, '2026-03-09');
    await expectDate(businessDay('2026-03-06', 1), '2026-03-10');
  });

  it("Another tenant's holiday is ignored", async () => {
    await holiday(tenant, '2026-01-01');
    await holiday(otherTenant, '2026-03-09');
    await expectDate(businessDay('2026-03-06', 1), '2026-03-09');
  });

  it('Several business days are counted', async () => {
    await holiday(tenant, '2026-01-01');
    await expectDate(businessDay('2026-03-05', 3), '2026-03-10');
  });

  it('Zero days on a business day returns the same day', async () => {
    await holiday(tenant, '2026-01-01');
    await expectDate(businessDay('2026-03-06', 0), '2026-03-06');
  });

  it('Zero days on a non-business day rolls forward', async () => {
    await holiday(tenant, '2026-01-01');
    await expectDate(businessDay('2026-03-07', 0), '2026-03-09');
  });

  it('Year without a loaded calendar is rejected', async () => {
    await holiday(tenant, '2026-12-30');
    const res = await businessDay('2026-12-28', 5);
    expectProblem(res, 422);
    expect(res.body.detail).toContain('2027');
  });

  it("Another tenant's calendar does not count as loaded", async () => {
    await holiday(tenant, '2026-12-30');
    await holiday(otherTenant, '2027-01-01');
    const res = await businessDay('2026-12-28', 5);
    expectProblem(res, 422);
    expect(res.body.detail).toContain('2027');
  });
});
