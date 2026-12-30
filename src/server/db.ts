import pg from 'pg';

// Datas puras voltam como texto AAAA-MM-DD. bigint de versão cabe com folga em number.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(20, (v) => Number(v));

const g = globalThis as unknown as { __dfPool?: pg.Pool };

export function pool(): pg.Pool {
  if (!g.__dfPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL não configurada. Veja .env.example.');
    g.__dfPool = new pg.Pool({
      connectionString,
      max: Number(process.env.DATABASE_POOL ?? 12),
      connectionTimeoutMillis: 5000,
      statement_timeout: 10000,
      idle_in_transaction_session_timeout: 10000,
    });
    g.__dfPool.on('error', (e) => console.error('[banco] conexão ociosa encerrada:', e.message));
  }
  return g.__dfPool;
}

export interface Db {
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values?: unknown[]): Promise<pg.QueryResult<T>>;
}

export async function rows<T extends pg.QueryResultRow>(text: string, values: unknown[] = [], db: Db = pool()): Promise<T[]> {
  return (await db.query<T>(text, values)).rows;
}

export async function one<T extends pg.QueryResultRow>(text: string, values: unknown[] = [], db: Db = pool()): Promise<T | null> {
  return (await db.query<T>(text, values)).rows[0] ?? null;
}

export async function transaction<T>(work: (tx: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
