import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { buildOpenApi, configureApp } from '../src/configure-app';

describe('app', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
  });

  afterAll(() => app.close());

  it('GET /v1/health reports ok when the database answers', async () => {
    await request(app.getHttpServer()).get('/v1/health').expect(200, { status: 'ok' });
  });

  it('unknown routes return RFC 9457 problem details', async () => {
    const res = await request(app.getHttpServer()).get('/v1/nope?x=1').expect(404);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toMatchObject({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      instance: '/v1/nope',
    });
  });

  // The committed openapi.json is the contract for the staff app and the WhiteBank apps.
  // Regenerate with: pnpm --filter @whitebank-lending/api openapi:emit
  it('openapi.json is up to date', () => {
    const file = join(__dirname, '..', 'openapi.json');
    const doc = JSON.stringify(buildOpenApi(app), null, 2) + '\n';
    if (process.env.UPDATE_OPENAPI) writeFileSync(file, doc);
    expect(readFileSync(file, 'utf8')).toBe(doc);
  });
});
