import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import {
  BusinessDaysService,
  Channel,
  CurrentChannel,
  PlatformModule,
  Roles,
  STAFF_ROLES,
  type ChannelPrincipal,
} from '../src/platform';
import { hashToken } from '../src/platform/auth';
import { ChannelClient, ChannelToken } from '../src/platform/channel-client.entity';
import { Holiday } from '../src/platform/holiday.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { Tenant } from '../src/platform/tenant.entity';

@Controller('probe')
class ProbeController {
  constructor(private readonly businessDays: BusinessDaysService) {}

  @Get('channel')
  @Channel()
  async channel(@CurrentChannel() channel: ChannelPrincipal) {
    return {
      customerRef: channel.customerRef,
      nextBusinessDay: await this.businessDays.addBusinessDays(channel.tenantId, '2026-03-06', 1),
    };
  }

  @Get('staff')
  @Roles(...STAFF_ROLES)
  staff() {
    return { ok: true };
  }
}

const VARS = [
  'CHANNEL_CLIENT_TENANT_ID',
  'CHANNEL_CLIENT_ID',
  'CHANNEL_CLIENT_SECRET',
  'IDENTITY_MODE',
  'NODE_ENV',
  'CORE_BANKING_MODE',
  'CREDIT_BUREAU_MODE',
  'KYC_MODE',
  'AML_MODE',
  'FRAUD_MODE',
  'INCOME_VERIFICATION_MODE',
  'ESIGNATURE_MODE',
  'STATEMENT_ANALYSIS_MODE',
] as const;
const SECRET = 'synthetic-channel-secret-32chars';

describe('platform-channel-access', () => {
  const saved = Object.fromEntries(VARS.map((v) => [v, process.env[v]]));
  let app: INestApplication;
  let db: DataSource;
  let tenant: string;
  let otherTenant: string;

  const setEnv = (vars: Partial<Record<(typeof VARS)[number], string | undefined>>) => {
    for (const [k, v] of Object.entries(vars))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  };
  const noChannelEnv = {
    CHANNEL_CLIENT_TENANT_ID: undefined,
    CHANNEL_CLIENT_ID: undefined,
    CHANNEL_CLIENT_SECRET: undefined,
  };

  const boot = async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, PlatformModule],
      controllers: [ProbeController],
    }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
  };

  const startupError = async (vars: Parameters<typeof setEnv>[0]) => {
    setEnv(vars);
    const opened: Promise<DataSource>[] = [];
    const initialize = DataSource.prototype.initialize;
    const spy = jest.spyOn(DataSource.prototype, 'initialize').mockImplementation(function (
      this: DataSource,
    ) {
      const ready = initialize.call(this);
      opened.push(ready);
      return ready;
    });
    try {
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
      await moduleRef.createNestApplication().init();
      return undefined;
    } catch (e) {
      return (e as Error).message;
    } finally {
      spy.mockRestore();
      await Promise.all(opened.map((ready) => ready.then((ds) => ds.destroy()).catch(() => {})));
    }
  };

  beforeEach(async () => {
    tenant = randomUUID();
    otherTenant = randomUUID();
    setEnv({ ...noChannelEnv, IDENTITY_MODE: 'simulated' });
    await boot();
    await db.getRepository(Tenant).insert([
      { tenantId: tenant, name: 'Synthetic Test Bank' },
      { tenantId: otherTenant, name: 'Second Test Bank' },
    ]);
  });

  afterEach(async () => {
    const tenants = [{ tenantId: tenant }, { tenantId: otherTenant }];
    await db.getRepository(ChannelClient).delete(tenants);
    await db.getRepository(Holiday).delete(tenants);
    await db.getRepository(StaffUser).delete(tenants);
    await db.getRepository(Tenant).delete(tenants);
    await app.close();
    setEnv(saved);
  });

  const http = () => request(app.getHttpServer());

  const seedCalendar = (tenantId: string) =>
    db.getRepository(Holiday).insert({ tenantId, date: '2026-01-01', name: 'Synthetic holiday' });

  const client = async (tenantId = tenant, clientId = `app-${randomUUID()}`) => {
    await db
      .getRepository(ChannelClient)
      .insert({ tenantId, clientId, secretHash: hashToken(SECRET) });
    return { id: clientId, secret: SECRET };
  };

  const requestToken = (id: string, secret: string, grantType = 'client_credentials') =>
    http().post('/v1/oauth/token').auth(id, secret).type('form').send({ grant_type: grantType });

  const channelToken = async (tenantId = tenant) => {
    const { id, secret } = await client(tenantId);
    const res = await requestToken(id, secret);
    expect(res.status).toBe(200);
    return res.body.access_token as string;
  };

  const staffToken = async (tenantId = tenant) => {
    const username = `u-${randomUUID()}`;
    await db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName: 'Synthetic user',
      title: 'Synthetic title',
      unit: 'Synthetic unit',
      roles: [...STAFF_ROLES],
    });
    const res = await http().post('/v1/auth/sessions').send({ username });
    expect(res.status).toBe(201);
    return res.body.token as string;
  };

  const callChannel = (token?: string, customerRef?: string) => {
    let req = http().get('/v1/probe/channel');
    if (token) req = req.set('Authorization', `Bearer ${token}`);
    if (customerRef !== undefined) req = req.set('X-Customer-Ref', customerRef);
    return req;
  };

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toMatchObject({ status });
  };

  const restartWith = async (clientId: string, secret: string) => {
    await app.close();
    setEnv({
      CHANNEL_CLIENT_TENANT_ID: tenant,
      CHANNEL_CLIENT_ID: clientId,
      CHANNEL_CLIENT_SECRET: secret,
    });
    await boot();
  };

  it('Valid credentials return a token', async () => {
    const { id, secret } = await client();
    const res = await requestToken(id, secret);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      access_token: expect.any(String),
      token_type: 'Bearer',
      expires_in: 900,
    });
    const row = await db
      .getRepository(ChannelToken)
      .findOneByOrFail({ tenantId: tenant, tokenHash: hashToken(res.body.access_token) });
    expect(Math.abs(row.expiresAt.getTime() - (Date.now() + 15 * 60_000))).toBeLessThan(60_000);
  });

  it('Credentials in the form body are accepted', async () => {
    const { id, secret } = await client();
    const res = await http()
      .post('/v1/oauth/token')
      .type('form')
      .send({ grant_type: 'client_credentials', client_id: id, client_secret: secret });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ access_token: expect.any(String), token_type: 'Bearer' });
  });

  it('Wrong secret is rejected', async () => {
    const { id } = await client();
    const res = await requestToken(id, 'wrong-secret-wrong-secret-wrong!!');
    expectProblem(res, 401);
    expect(res.headers['www-authenticate']).toBe('Basic');
  });

  it('Unknown client is rejected', async () => {
    expectProblem(await requestToken('nobody', SECRET), 401);
  });

  it('Unsupported grant type is rejected', async () => {
    const { id, secret } = await client();
    expectProblem(await requestToken(id, secret, 'password'), 400);
  });

  it('Client from the environment can get a token', async () => {
    const id = `env-app-${randomUUID()}`;
    await restartWith(id, SECRET);
    expect((await requestToken(id, SECRET)).status).toBe(200);
  });

  it('Old secret stops working after rotation', async () => {
    const id = `env-app-${randomUUID()}`;
    const rotated = `${SECRET}-rotated`;
    await restartWith(id, SECRET);
    await restartWith(id, rotated);
    expectProblem(await requestToken(id, SECRET), 401);
    expect((await requestToken(id, rotated)).status).toBe(200);
  });

  it('Partial channel client configuration stops startup', async () => {
    const error = await startupError({
      CHANNEL_CLIENT_ID: `env-app-${randomUUID()}`,
      CHANNEL_CLIENT_SECRET: SECRET,
    });
    expect(error).toContain('must be set together');
  });

  it('Short channel client secret stops startup', async () => {
    const error = await startupError({
      CHANNEL_CLIENT_TENANT_ID: tenant,
      CHANNEL_CLIENT_ID: `env-app-${randomUUID()}`,
      CHANNEL_CLIENT_SECRET: SECRET.slice(1),
    });
    expect(error).toContain('at least 32 characters');
  });

  it('Channel client for an unknown tenant stops startup', async () => {
    const error = await startupError({
      CHANNEL_CLIENT_TENANT_ID: randomUUID(),
      CHANNEL_CLIENT_ID: `env-app-${randomUUID()}`,
      CHANNEL_CLIENT_SECRET: SECRET,
    });
    expect(error).toContain('names no tenant');
  });

  it('Channel client of another tenant is not taken over', async () => {
    const { id } = await client(otherTenant, `shared-app-${randomUUID()}`);
    const error = await startupError({
      CHANNEL_CLIENT_TENANT_ID: tenant,
      CHANNEL_CLIENT_ID: id,
      CHANNEL_CLIENT_SECRET: `${SECRET}-takeover`,
    });
    expect(error).toContain('belongs to another tenant');
    const row = await db.getRepository(ChannelClient).findOneByOrFail({ clientId: id });
    expect(row.tenantId).toBe(otherTenant);
    expect((await requestToken(id, SECRET)).status).toBe(200);
  });

  it('placeholder secret from .env.example is refused in production', async () => {
    const error = await startupError({
      NODE_ENV: 'production',
      CORE_BANKING_MODE: 'simulated',
      CREDIT_BUREAU_MODE: 'simulated',
      KYC_MODE: 'simulated',
      AML_MODE: 'simulated',
      FRAUD_MODE: 'simulated',
      INCOME_VERIFICATION_MODE: 'simulated',
      ESIGNATURE_MODE: 'simulated',
      STATEMENT_ANALYSIS_MODE: 'simulated',
      CHANNEL_CLIENT_TENANT_ID: tenant,
      CHANNEL_CLIENT_ID: `env-app-${randomUUID()}`,
      CHANNEL_CLIENT_SECRET: 'dev-only-channel-secret-change-me-0000',
    });
    expect(error).toContain('public .env.example placeholder');
  });

  it('Basic credentials with client_id echoed in the body are accepted', async () => {
    const { id, secret } = await client();
    const res = await http()
      .post('/v1/oauth/token')
      .auth(id, secret)
      .type('form')
      .send({ grant_type: 'client_credentials', client_id: id });
    expect(res.status).toBe(200);
  });

  it('Missing token on a channel route is rejected', async () => {
    expectProblem(await callChannel(undefined, 'CUST-0001'), 401);
  });

  it('Expired channel token is rejected', async () => {
    const token = await channelToken();
    await db
      .getRepository(ChannelToken)
      .update(
        { tenantId: tenant, tokenHash: hashToken(token) },
        { expiresAt: new Date(Date.now() - 1000) },
      );
    expectProblem(await callChannel(token, 'CUST-0001'), 401);
  });

  it('Staff token on a channel route is refused', async () => {
    expectProblem(await callChannel(await staffToken(), 'CUST-0001'), 403);
  });

  it('Channel token on a staff route is refused', async () => {
    const res = await http()
      .get('/v1/probe/staff')
      .set('Authorization', `Bearer ${await channelToken()}`);
    expectProblem(res, 403);
  });

  it('Channel token reaches a channel route', async () => {
    await seedCalendar(tenant);
    const res = await callChannel(await channelToken(), 'CUST-0001');
    expect(res.status).toBe(200);
    expect(res.body.customerRef).toBe('CUST-0001');
  });

  it('Missing customer reference is rejected', async () => {
    expectProblem(await callChannel(await channelToken()), 400);
  });

  it('Malformed customer reference is rejected', async () => {
    expectProblem(await callChannel(await channelToken(), 'CUST 0001;'), 400);
  });

  it("Another tenant's client sees none of this tenant's holidays", async () => {
    const holidays = db.getRepository(Holiday);
    await holidays.insert({ tenantId: tenant, date: '2026-03-09', name: 'Synthetic holiday' });
    await seedCalendar(otherTenant);
    const res = await callChannel(await channelToken(otherTenant), 'CUST-0001');
    expect(res.status).toBe(200);
    expect(res.body.nextBusinessDay).toBe('2026-03-09');
  });
});
