import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';

/** Cada arquivo usa um banco próprio, copiado do modelo migrado. */
export async function freshDb(name: string) {
  const base = process.env.TEST_PG!;
  const root = new pg.Client({ connectionString: `${base}postgres` });
  await root.connect();
  const db = `t_${name}`;
  await root.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`);
  for (let i = 0; ; i++) {
    try { await root.query(`CREATE DATABASE ${db} TEMPLATE modelo_teste`); break; } catch (e) {
      if (i > 40 || (e as { code?: string }).code !== '55006') throw e;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  await root.end();
  process.env.DATABASE_URL = base + db;
  process.env.AUTH_SECRET = randomBytes(40).toString('base64url');
  process.env.APP_URL = 'http://localhost:3000';
}
export const sql = async <T extends pg.QueryResultRow>(q: string, v: unknown[] = []) => (await import('@/server/db')).rows<T>(q, v);
export const setClock = (local: string | null) => sql(`UPDATE test_clock SET fixed = $1::timestamp AT TIME ZONE 'America/Sao_Paulo'`, [local]);
export const key = () => randomUUID();
let count = 0;
export async function customer(name = 'Cliente Fictício', phone?: string) {
  const id = randomUUID();
  const n = ++count; // lido antes de qualquer await: chamadas paralelas não podem dividir telefone
  await sql(`INSERT INTO accounts (id, name, email, username) VALUES ($1, $2, $3, $4)`, [id, name, `c${n}@teste.invalid`, `cliente${n}`]);
  const p = phone ?? `+5511990${String(100000 + n)}`;
  const c = (await sql<{ id: string }>(`INSERT INTO customers (account_id, name, phone, email, origin) VALUES ($1, $2, $3, $4, 'web') RETURNING id`, [id, name, p, `c${n}@teste.invalid`]))[0]!;
  return { account: id, id: c.id, phone: p };
}
export async function open(date: string, ...hours: number[]) {
  const { setSlot, adminDay } = await import('@/domain/agenda');
  for (const hour of hours) await setSlot({ date, hour, open: true, version: (await adminDay(date)).slots[hour]!.version });
  return (await adminDay(date)).slots.filter((s) => hours.includes(s.hour)).map((s) => ({ id: s.id!, version: s.version, hour: s.hour }));
}
export const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { code: string }).code; } };
