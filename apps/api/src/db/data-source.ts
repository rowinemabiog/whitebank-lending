import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { DataSource, DataSourceOptions } from 'typeorm';

// Local .env only; CI and prod set real env vars, which win. (Not process.loadEnvFile: Jest sandboxes process.env.)
const envFile = `${process.cwd()}/.env`;
if (existsSync(envFile)) {
  for (const [key, value] of Object.entries(parseEnv(readFileSync(envFile, 'utf8'))))
    process.env[key] ??= value;
}

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');

export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: [`${__dirname}/../**/*.entity.{ts,js}`],
  migrations: [`${__dirname}/migrations/*.{ts,js}`],
  // Generated uuids use gen_random_uuid(), built into Postgres 13+, so no extension is installed.
  uuidExtension: 'pgcrypto',
  installExtensions: false,
};

export default new DataSource(dataSourceOptions);
