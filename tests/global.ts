import pg from 'pg';
import { migrate, seedBase } from '../scripts/lib';

type Local = { start(o: object): Promise<{ url(db: string): string }> };
/** Relógio controlável: troca o corpo de ag_now() apenas nos bancos de teste. */
export const CLOCK_SQL = `CREATE TABLE test_clock (id int PRIMARY KEY DEFAULT 1, fixed timestamptz);
INSERT INTO test_clock (fixed) VALUES (NULL);
CREATE OR REPLACE FUNCTION ag_now() RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT coalesce((SELECT fixed FROM test_clock WHERE id = 1), clock_timestamp()) $$;`;

export async function buildTemplate(url: (db: string) => string, name: string) {
  const root = new pg.Client({ connectionString: url('postgres') });
  await root.connect();
  await root.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await root.query(`CREATE DATABASE ${name}`);
  await root.end();
  await migrate(url(name));
  await seedBase(url(name));
  const c = new pg.Client({ connectionString: url(name) });
  await c.connect();
  await c.query(CLOCK_SQL);
  await c.end();
}
export default async function setup() {
  const local = (await import('../scripts/pg-local.mjs' as string)) as Local;
  const server = await local.start({ port: 55433, name: 'pg-teste', fast: true });
  await buildTemplate(server.url, 'modelo_teste');
  process.env.TEST_PG = server.url('');
}
