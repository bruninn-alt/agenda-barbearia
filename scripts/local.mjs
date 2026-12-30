// Um comando para tudo em desenvolvimento: banco, .env, migrações, base, site e lembretes.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ensureDatabase, loadEnv, root, start } from './pg-local.mjs';

const env = path.join(root, '.env');
if (!existsSync(env)) { await writeFile(env, (await readFile(path.join(root, '.env.example'), 'utf8')).replace(/^AUTH_SECRET=$/m, `AUTH_SECRET=${randomBytes(48).toString('base64url')}`)); console.log('.env criado com um segredo novo.'); }
await loadEnv(); const url = new URL(process.env.DATABASE_URL);
if (!process.argv.includes('--sem-banco') && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === '55432') await start({ port: 55432 });
await ensureDatabase(url.href);
const bin = (p) => path.join(root, 'node_modules', ...p.split('/')); const tsx = ['--import', 'tsx']; // sem o executável do tsx: ele abre um socket local que ambientes restritos proíbem
for (const f of ['migrate.ts', 'seed-base.ts', ...(process.argv.includes('--demo') ? ['seed-demo.ts'] : [])]) if (spawnSync(process.execPath, [...tsx, path.join('scripts', f)], { cwd: root, stdio: 'inherit' }).status !== 0) process.exit(1);
const kids = [spawn(process.execPath, [bin('next/dist/bin/next'), 'dev', '-H', 'localhost', '-p', new URL(process.env.APP_URL).port || '3000'], { cwd: root, stdio: 'inherit' }), spawn(process.execPath, [...tsx, 'worker/index.ts'], { cwd: root, stdio: 'inherit' })];
const stop = () => { for (const k of kids) k.kill(); process.exit(); }; process.on('SIGINT', stop); process.on('SIGTERM', stop); kids[0].on('exit', stop);
console.log('\nPara parar: Ctrl+C. O banco local continua ligado; encerre com: npm run db:local -- parar');
