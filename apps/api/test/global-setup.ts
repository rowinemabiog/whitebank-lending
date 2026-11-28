import dataSource from '../src/db/data-source';
import { seedDemoData } from '../src/db/seed';

// Runs pending migrations and the demo seed once before all suites, locally and in CI.
export default async function globalSetup() {
  await dataSource.initialize();
  await dataSource.runMigrations();
  await seedDemoData(dataSource);
  await dataSource.destroy();
}
