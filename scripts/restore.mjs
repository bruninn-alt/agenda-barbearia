// Restaura uma cópia em um banco VAZIO e confere linha a linha. Nunca grava sobre um banco em uso.
// Uso: node scripts/restore.mjs <pasta-da-copia> --url <banco-novo> --imagens <pasta-nova>
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import pg from 'pg';
import { ensureDatabase, root } from './pg-local.mjs';
import { FORA, resumo, tabelas } from './copia.mjs';

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; }; const de = process.argv[2], url = arg('--url'), img = arg('--imagens');
if (!de || de.startsWith('--') || !url || !img) { console.error('Uso: node scripts/restore.mjs <pasta-da-copia> --url <banco-novo> --imagens <pasta-nova>'); process.exit(2); }
const pasta = path.resolve(de); const m = JSON.parse(await readFile(path.join(pasta, 'manifesto.json'), 'utf8')); if (m.formato !== 1) throw new Error('Formato de cópia desconhecido.');
const ler = async (t) => { const gz = await readFile(path.join(pasta, 'banco', `${t}.jsonl.gz`)); if (createHash('sha256').update(gz).digest('hex') !== m.tabelas[t].arquivo) throw new Error(`Arquivo de ${t} alterado ou corrompido.`); return gunzipSync(gz).toString('utf8').split('\n').filter(Boolean); };
for (const t of Object.keys(m.tabelas)) await ler(t); // confere tudo antes de criar qualquer coisa
const destino = path.resolve(img); if (existsSync(destino) && (await readdir(destino)).length) throw new Error(`A pasta ${destino} não está vazia.`);
await ensureDatabase(url); const c = new pg.Client({ connectionString: url }); await c.connect();
try {
  if ((await c.query(`SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind = 'r' AND n.nspname = 'public' LIMIT 1`)).rowCount) throw new Error('O banco de destino já tem tabelas. Use um banco novo.');
  const r = spawnSync(process.execPath, ['--import', 'tsx', path.join('scripts', 'migrate.ts')], { cwd: root, stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } }); if (r.status !== 0) throw new Error('As migrações falharam.');
  const agora = new Map((await c.query('SELECT name, checksum FROM schema_migrations')).rows.map((x) => [x.name, x.checksum])); for (const x of m.migracoes) if (agora.get(x.name) !== x.checksum) throw new Error(`Esta versão do código não tem a migração ${x.name} da cópia. Use a mesma versão ou uma mais nova.`);
  await c.query('BEGIN'); await c.query(`SET LOCAL TimeZone = 'UTC'`); const lista = (await tabelas(c)).filter((t) => !FORA.includes(t.nome)); await c.query(`TRUNCATE ${lista.map((t) => t.id).join(', ')} CASCADE`);
  for (const t of lista) {
    if (!m.tabelas[t.nome]) continue; const linhas = await ler(t.nome); if (linhas.length) await c.query(`INSERT INTO ${t.id} (${t.colunas}) OVERRIDING SYSTEM VALUE SELECT ${t.colunas} FROM json_populate_recordset(NULL::${t.id}, $1::json)`, [`[${linhas.join(',')}]`]);
    if (t.identidade && linhas.length) await c.query(`SELECT setval(pg_get_serial_sequence($1, $2), (SELECT max(${pg.escapeIdentifier(t.identidade)}) FROM ${t.id}))`, [t.id, t.identidade]);
    // Colunas criadas por migrações posteriores à cópia não participam da conferência.
    const cols = linhas.length ? Object.keys(JSON.parse(linhas[0])).map(pg.escapeIdentifier).join(', ') : t.colunas; const volta = (await c.query(`SELECT row_to_json(x)::text AS j FROM (SELECT ${cols} FROM ${t.id}) x`)).rows.map((x) => x.j);
    if (volta.length !== m.tabelas[t.nome].linhas || resumo(volta) !== m.tabelas[t.nome].resumo) throw new Error(`A conferência de ${t.nome} não bateu. Nada foi gravado.`);
  }
  // Lembretes vencidos desde a cópia podem já ter saído. Não repete.
  const p = await c.query(`UPDATE outbox SET status = 'cancelled', last_error = 'restaurado de cópia', updated_at = now() WHERE status IN ('pending', 'processing', 'reconciling') AND run_at <= now()`);
  await c.query('COMMIT'); if (m.imagens) await cp(path.join(pasta, 'imagens'), destino, { recursive: true });
  console.log(`Restaurado e conferido: ${Object.values(m.tabelas).reduce((a, t) => a + t.linhas, 0)} linhas em ${Object.keys(m.tabelas).length} tabelas. ${p.rowCount} lembrete(s) vencido(s) cancelado(s). Todos precisam entrar de novo.`);
} catch (e) { await c.query('ROLLBACK').catch(() => undefined); console.error(e.message); process.exitCode = 1; } finally { await c.end(); }