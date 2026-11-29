import { Controller, Get, INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { dataSourceOptions } from '../src/db/data-source';
import { RemoveDemoSeedRows1795872090032 } from '../src/db/migrations/1795872090032-RemoveDemoSeedRows';
import { seedDemoData } from '../src/db/seed';
import { Roles, STAFF_ROLES, type StaffRole } from '../src/platform';
import { hashToken } from '../src/platform/auth';
import { Holiday } from '../src/platform/holiday.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { Tenant } from '../src/platform/tenant.entity';

@Controller('probe')
class ProbeController {
  @Get('ops')
  @Roles('ops')
  readOps() {
    return { ok: true };
  }

  @Post('ops')
  @Roles('ops')
  writeOps() {
    return { ok: true };
  }

  @Post('compliance')
  @Roles('ops', 'compliance')
  writeCompliance() {
    return { ok: true };
  }

  @Get('none')
  readNone() {
    return { ok: true };
  }
}

const SEEDED = STAFF_ROLES.map(String);

describe('platform-staff-identity', () => {
  let app: INestApplication;
  let db: DataSource;
  let tenant: string;
  let otherTenant: string;
  const nodeEnv = process.env.NODE_ENV;

  beforeEach(async () => {
    tenant = randomUUID();
    otherTenant = randomUUID();
    process.env.IDENTITY_MODE = 'simulated';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
  });

  afterEach(async () => {
    await db.query(`DELETE FROM staff_sessions WHERE token_hash = ANY($1)`, [
      seededTokens.splice(0).map(hashToken),
    ]);
    process.env.NODE_ENV = nodeEnv;
    await db.getRepository(Holiday).delete([{ tenantId: tenant }, { tenantId: otherTenant }]);
    await db.getRepository(StaffUser).delete([{ tenantId: tenant }, { tenantId: otherTenant }]);
    await db.getRepository(Tenant).delete({ tenantId: tenant });
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  const seededTokens: string[] = [];
  const signIn = (username: string) => http().post('/v1/auth/sessions').send({ username });
  /** Signs in a seeded persona; its session is deleted after the test. */
  const signInSeeded = async (username: string) => {
    const res = await signIn(username);
    seededTokens.push(res.body.token);
    return res;
  };

  const signedIn = async (roles: StaffRole[], tenantId = tenant) => {
    const username = `u-${randomUUID()}`;
    await db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName: 'Synthetic user',
      title: 'Synthetic title',
      unit: 'Synthetic unit',
      roles,
    });
    const res = await signIn(username);
    expect(res.status).toBe(201);
    return res.body.token as string;
  };

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toMatchObject({ status });
  };

  it('Simulated sign-in returns a token and roles', async () => {
    const res = await signInSeeded('opssup');
    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.roles).toEqual(['ops', 'opssup']);
    const eightHours = Date.now() + 8 * 3_600_000;
    expect(Math.abs(Date.parse(res.body.expiresAt) - eightHours)).toBeLessThan(60_000);
  });

  it('Sign-in is refused when the identity mode is not simulated', async () => {
    delete process.env.IDENTITY_MODE;
    expectProblem(await signIn('ops'), 403);
  });

  it('Sign-in is refused in production', async () => {
    process.env.NODE_ENV = 'production';
    expectProblem(await signIn('ops'), 403);
  });

  it('Unknown user is rejected', async () => {
    const res = await signIn('nobody');
    expectProblem(res, 401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
  });

  it('Seeded personas are listed', async () => {
    const res = await http().get('/v1/auth/simulated-users');
    expect(res.status).toBe(200);
    const seeded = (res.body as { username: string }[]).filter((u) => SEEDED.includes(u.username));
    expect(seeded.map((u) => u.username).sort()).toEqual([...SEEDED].sort());
    for (const user of seeded)
      expect(user).toEqual({
        username: user.username,
        displayName: expect.any(String),
        title: expect.any(String),
      });
  });

  it('Simulated user list is refused when the identity mode is not simulated', async () => {
    delete process.env.IDENTITY_MODE;
    expectProblem(await http().get('/v1/auth/simulated-users'), 403);
  });

  it('Missing token is rejected', async () => {
    const res = await http().get('/v1/me');
    expectProblem(res, 401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
  });

  it('Expired token is rejected', async () => {
    const token = await signedIn(['branch']);
    const tokenHash = hashToken(token);
    await db.query(
      `UPDATE staff_sessions SET expires_at = now() - interval '1 second' WHERE token_hash = $1`,
      [tokenHash],
    );
    expectProblem(await http().get('/v1/me').auth(token, { type: 'bearer' }), 401);
  });

  it('Health check needs no token', async () => {
    await http().get('/v1/health').expect(200);
  });

  it('Signed-out token is rejected', async () => {
    const token = await signedIn(['branch']);
    await http().delete('/v1/auth/sessions/current').auth(token, { type: 'bearer' }).expect(204);
    expectProblem(await http().get('/v1/me').auth(token, { type: 'bearer' }), 401);
  });

  it('Profile is returned', async () => {
    const { body } = await signInSeeded('approver');
    const res = await http().get('/v1/me').auth(body.token, { type: 'bearer' });
    expect({ status: res.status, body: res.body }).toEqual({
      status: 200,
      body: {
        username: 'approver',
        displayName: 'Rina Aquino',
        title: 'Approver',
        unit: 'Authority ₱1,000,000 · grades A–C',
        roles: ['approver'],
        tenantName: 'Kalinaw Bank',
      },
    });
  });

  it("Another tenant's user gets their own tenant name", async () => {
    await db.getRepository(Tenant).insert({ tenantId: tenant, name: 'Second Test Bank' });
    const token = await signedIn(['branch']);
    const res = await http().get('/v1/me').auth(token, { type: 'bearer' });
    expect(res.status).toBe(200);
    expect(res.body.tenantName).toBe('Second Test Bank');
  });

  it("Role outside the route's list is refused", async () => {
    const token = await signedIn(['branch']);
    expectProblem(await http().get('/v1/probe/ops').auth(token, { type: 'bearer' }), 403);
  });

  it("Role in the route's list is allowed", async () => {
    const token = await signedIn(['ops', 'opssup']);
    await http().get('/v1/probe/ops').auth(token, { type: 'bearer' }).expect(200);
  });

  it('Route without roles is refused', async () => {
    const token = await signedIn([...STAFF_ROLES]);
    expectProblem(await http().get('/v1/probe/none').auth(token, { type: 'bearer' }), 403);
  });

  it('Compliance can read any staff route', async () => {
    const token = await signedIn(['compliance']);
    await http().get('/v1/probe/ops').auth(token, { type: 'bearer' }).expect(200);
  });

  it('Compliance cannot change data outside its routes', async () => {
    const token = await signedIn(['compliance']);
    expectProblem(await http().post('/v1/probe/ops').auth(token, { type: 'bearer' }), 403);
  });

  it('Compliance can act on routes that name it', async () => {
    const token = await signedIn(['compliance']);
    await http().post('/v1/probe/compliance').auth(token, { type: 'bearer' }).expect(201);
  });

  it("Another tenant's user sees none of this tenant's holidays", async () => {
    const holidays = db.getRepository(Holiday);
    await holidays.insert({ tenantId: tenant, date: '2026-03-09', name: 'Synthetic holiday' });
    await holidays.insert({ tenantId: otherTenant, date: '2026-01-01', name: 'Synthetic holiday' });
    const token = await signedIn(['branch'], otherTenant);
    const res = await http()
      .get('/v1/calendar/business-day')
      .auth(token, { type: 'bearer' })
      .query({ from: '2026-03-06', days: 1 });
    expect({ status: res.status, body: res.body }).toEqual({
      status: 200,
      body: { date: '2026-03-09' },
    });
  });

  const withFreshDb = async (use: (fresh: DataSource) => Promise<void>) => {
    const url = new URL(process.env.DATABASE_URL!);
    url.pathname += '_fresh';
    const name = `"${url.pathname.slice(1)}"`;
    await db.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await db.query(`CREATE DATABASE ${name}`);
    const fresh = new DataSource({
      ...dataSourceOptions,
      url: url.toString(),
    } as DataSourceOptions);
    try {
      await fresh.initialize();
      await fresh.runMigrations();
      await use(fresh);
    } finally {
      if (fresh.isInitialized) await fresh.destroy();
      await db.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    }
  };
  const count = async (d: DataSource, table: string) =>
    Number((await d.query(`SELECT count(*) AS n FROM "${table}"`))[0].n);

  it('Migrations alone create no personas or tenant', async () => {
    await withFreshDb(async (fresh) => {
      for (const table of ['staff_users', 'tenants', 'loan_products', 'cases'])
        expect([table, await count(fresh, table)]).toEqual([table, 0]);
    });
  });

  it('Demo seed runs again after the seeded cases move on', async () => {
    await withFreshDb(async (fresh) => {
      await seedDemoData(fresh);
      const names = [
        'Synthetic Applicant Eleven',
        'Synthetic Applicant Three',
        'Synthetic Applicant Two',
      ];
      await fresh.query(`UPDATE "cases" SET "stage" = 'disbursed' WHERE "display_name" = ANY($1)`, [
        names,
      ]);

      await seedDemoData(fresh);

      expect(
        await fresh.query(
          `SELECT "display_name", "stage" FROM "cases" WHERE "display_name" = ANY($1) ORDER BY 1`,
          [names],
        ),
      ).toEqual(names.map((display_name) => ({ display_name, stage: 'disbursed' })));
    });
  });

  it('Removing demo personas leaves other tenants unchanged', async () => {
    await withFreshDb(async (fresh) => {
      await seedDemoData(fresh);
      await fresh.getRepository(Tenant).insert({ tenantId: otherTenant, name: 'Second Test Bank' });
      await fresh.getRepository(StaffUser).insert({
        tenantId: otherTenant,
        username: 'other-tenant-user',
        displayName: 'Synthetic user',
        title: 'Synthetic title',
        unit: 'Synthetic unit',
        roles: ['branch'],
      });
      const runner = fresh.createQueryRunner();
      try {
        await new RemoveDemoSeedRows1795872090032().up(runner);
      } finally {
        await runner.release();
      }
      expect(await fresh.getRepository(Tenant).find({ order: { name: 'ASC' } })).toEqual([
        { tenantId: otherTenant, name: 'Second Test Bank' },
      ]);
      const users = await fresh.getRepository(StaffUser).find();
      expect(users.map((u) => [u.tenantId, u.username])).toEqual([
        [otherTenant, 'other-tenant-user'],
      ]);
    });
  });

  it('Demo seed in production writes no personas or tenant', async () => {
    const before = [await count(db, 'staff_users'), await count(db, 'tenants')];
    process.env.NODE_ENV = 'production';
    await expect(seedDemoData(db)).rejects.toThrow('Demo seed is refused in production');
    process.env.NODE_ENV = nodeEnv;
    expect([await count(db, 'staff_users'), await count(db, 'tenants')]).toEqual(before);
  });
});
