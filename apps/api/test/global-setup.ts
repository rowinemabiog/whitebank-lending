import dataSource from '../src/db/data-source';

// Runs pending migrations once before all suites, locally and in CI.
export default async function globalSetup() {
  await dataSource.initialize();
  await dataSource.runMigrations();
  await dataSource.destroy();
}
