import { dbUrl, loadEnv, migrate } from './lib';
await loadEnv();
await migrate(dbUrl(), console.log);
console.log('Migrações em dia.');
