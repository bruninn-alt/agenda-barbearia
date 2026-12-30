// PostgreSQL 18 local sem Docker nem instalação. Uso: node scripts/pg-local.mjs [parar]
import { execFile, spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plat = `${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}`;
const packaged = path.join(root, 'node_modules', '@embedded-postgres', plat, 'native');
// Os executáveis do PostgreSQL no Windows não aceitam caminhos longos. Nesse caso uso uma pasta curta.
const short = process.platform !== 'win32' || root.length < 110;
export const pgHome = process.env.AGENDA_PG_HOME ?? (short ? path.join(root, '.dados') : path.join(os.tmpdir(), 'agenda-barbearia-local'));
const exe = (n) => (process.platform === 'win32' ? `${n}.exe` : n);

export async function binaries() {
  if (!existsSync(packaged)) throw new Error(`Pacote do PostgreSQL ausente para ${plat}. Rode npm install ou use o compose.yaml.`);
  if (short) return path.join(packaged, 'bin');
  const dst = path.join(pgHome, 'pg18'); if (!existsSync(path.join(dst, 'pronto'))) { await mkdir(dst, { recursive: true }); await cp(packaged, dst, { recursive: true }); await writeFile(path.join(dst, 'pronto'), 'ok'); }
  return path.join(dst, 'bin');
}
const run = (file, args, env = {}) => { const r = spawnSync(file, args, { env: { ...process.env, ...env }, encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, timeout: 60000 }); if (r.status !== 0) throw new Error(`${path.basename(file)}: ${(r.stderr || r.error?.message || '').slice(0, 600)}`); };

export async function start({ port = 55432, name = 'pg', fast = false } = {}) {
  const bin = await binaries(); const data = path.join(pgHome, name); const ctl = path.join(bin, exe('pg_ctl'));
  if (!existsSync(path.join(data, 'PG_VERSION'))) {
    await mkdir(pgHome, { recursive: true }); const pw = path.join(pgHome, `${name}.senha`); await writeFile(pw, 'agenda_local');
    run(path.join(bin, exe('initdb')), ['-D', data, '-U', 'agenda', `--pwfile=${pw}`, '-A', 'scram-sha-256', '-E', 'UTF8', '--locale=C', '--no-sync']);
  }
  if (spawnSync(ctl, ['-D', data, 'status'], { windowsHide: true }).status !== 0) {
    // Só escuta na própria máquina.
    const opts = `-p ${port} -c listen_addresses=127.0.0.1 -c max_connections=80${fast ? ' -c fsync=off -c synchronous_commit=off -c full_page_writes=off' : ''}`;
    await new Promise((ok, no) => { const c = execFile(ctl, ['-D', data, '-l', path.join(pgHome, `${name}.log`), '-o', opts, '-w', '-t', '40', 'start'], { windowsHide: true }); c.stdout?.destroy(); c.stderr?.destroy(); c.on('error', no); c.on('exit', (code) => (code === 0 ? ok() : no(new Error(`pg_ctl saiu com ${code}. Veja ${path.join(pgHome, `${name}.log`)}`)))); });
  }
  return { url: (db) => `postgresql://agenda:agenda_local@127.0.0.1:${port}/${db}`, stop: () => run(ctl, ['-D', data, '-m', 'fast', '-w', 'stop']), log: path.join(pgHome, `${name}.log`) };
}
export async function ensureDatabase(url) {
  const { default: pg } = await import('pg'); const u = new URL(url); const db = u.pathname.slice(1); u.pathname = '/postgres';
  const c = new pg.Client({ connectionString: u.href }); await c.connect();
  try { if (!(await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [db])).rowCount) await c.query(`CREATE DATABASE ${c.escapeIdentifier(db)}`); } finally { await c.end(); }
}
export async function loadEnv() {
  const f = path.join(root, '.env'); if (!existsSync(f)) return;
  for (const l of (await readFile(f, 'utf8')).split(/\r?\n/)) { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(l); if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1'); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await loadEnv(); const url = new URL(process.env.DATABASE_URL ?? 'postgresql://agenda:agenda_local@127.0.0.1:55432/agenda_barbearia');
  if (process.argv[2] === 'parar') { const bin = await binaries(); run(path.join(bin, exe('pg_ctl')), ['-D', path.join(pgHome, 'pg'), '-m', 'fast', '-w', 'stop']); console.log('Banco local encerrado.'); }
  else { await start({ port: Number(url.port || 55432) }); await ensureDatabase(url.href); console.log(`Banco local pronto em 127.0.0.1:${url.port}. Dados em ${path.join(pgHome, 'pg')}`); }
}
