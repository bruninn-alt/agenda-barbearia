import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { DEFAULT_CONTENT } from '../src/lib/content';

export async function loadEnv() { const m = (await import('./pg-local.mjs' as string)) as { loadEnv(): Promise<void> }; await m.loadEnv(); }

/** Aplica os arquivos de db/migrations em ordem. Um arquivo já aplicado e alterado interrompe a execução. */
export async function migrate(url: string, log: (s: string) => void = () => undefined) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await c.query('SELECT pg_advisory_lock(441441)');
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    const dir = path.join(process.cwd(), 'db', 'migrations'); const done = new Map((await c.query<{ name: string; checksum: string }>('SELECT name, checksum FROM schema_migrations')).rows.map((r) => [r.name, r.checksum]));
    for (const f of (await readdir(dir)).filter((x) => x.endsWith('.sql')).sort()) {
      const sql = (await readFile(path.join(dir, f), 'utf8')).replace(/\r\n/g, '\n'); const sum = createHash('sha256').update(sql).digest('hex');
      if (done.has(f)) { if (done.get(f) !== sum) throw new Error(`A migração ${f} foi alterada depois de aplicada. Crie um novo arquivo.`); continue; }
      await c.query('BEGIN');
      try { await c.query(sql); await c.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [f, sum]); await c.query('COMMIT'); log(`aplicada ${f}`); } catch (e) { await c.query('ROLLBACK'); throw e; }
    }
  } finally { await c.end(); }
}

/** Instalação comercial: Cabelo a R$ 45,00, perfil da casa, exemplos em rascunho e nenhuma hora aberta. Pode repetir. */
export async function seedBase(url: string) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await c.query('BEGIN'); await c.query('INSERT INTO settings (id, average_price_cents) VALUES (1, 4500) ON CONFLICT DO NOTHING');
    if (!(await c.query('SELECT 1 FROM services LIMIT 1')).rowCount) {
      await c.query(`INSERT INTO services (name, description, price_cents, category, tool, status, is_example, sort) VALUES
        ('Cabelo', 'Corte combinado na cadeira, do seu jeito.', 4500, 'Cabelo', 'tesoura', 'active', false, 1),
        ('Barba', '', 0, 'Barba', 'navalha', 'draft', true, 2), ('Bigode', '', 0, 'Barba', 'pente', 'draft', true, 3),
        ('Degradê', '', 0, 'Cabelo', 'maquina', 'draft', true, 4), ('Tesoura', '', 0, 'Cabelo', 'tesoura', 'draft', true, 5), ('Cabelo com barba', '', 0, 'Combinado', 'pincel', 'draft', true, 6)`);
    }
    await c.query(`INSERT INTO page_revisions (status, content, published_at) SELECT 'published', $1, now() WHERE NOT EXISTS (SELECT 1 FROM page_revisions WHERE status = 'published')`, [JSON.stringify(DEFAULT_CONTENT)]);
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { await c.end(); }
}
export const dbUrl = () => { if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não configurada. Copie .env.example para .env.'); return process.env.DATABASE_URL; };
