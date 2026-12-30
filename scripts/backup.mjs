// Cópia de segurança completa: banco (leitura consistente) e imagens. Funciona no Windows e no Linux, sem pg_dump.
// Uso: node scripts/backup.mjs [--pasta backups]
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import pg from 'pg';
import { loadEnv, root } from './pg-local.mjs';
import { FORA, resumo, tabelas } from './copia.mjs';

await loadEnv(); const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não configurada.');
const quando = new Date(); const nome = quando.toISOString().slice(0, 19).replace(/[:T]/g, '-'); const base = path.resolve(root, arg('--pasta') ?? 'backups'); const tmp = path.join(base, `.${nome}.parcial`), fim = path.join(base, nome); await mkdir(path.join(tmp, 'banco'), { recursive: true, mode: 0o700 });
const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect(); const manifesto = { formato: 1, criado: quando.toISOString(), servidor: (await c.query('SHOW server_version')).rows[0].server_version, fora: FORA, migracoes: [], tabelas: {}, imagens: false };
try {
  // Uma única fotografia do banco: reservas feitas durante a cópia não a deixam pela metade.
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'); await c.query(`SET LOCAL TimeZone = 'UTC'`);
  manifesto.migracoes = (await c.query('SELECT name, checksum FROM schema_migrations ORDER BY name')).rows;
  for (const t of await tabelas(c)) { if (FORA.includes(t.nome)) continue; const linhas = (await c.query(`SELECT row_to_json(x)::text AS j FROM (SELECT ${t.colunas} FROM ${t.id}) x`)).rows.map((r) => r.j); const gz = gzipSync(linhas.join('\n')); await writeFile(path.join(tmp, 'banco', `${t.nome}.jsonl.gz`), gz, { mode: 0o600 }); manifesto.tabelas[t.nome] = { linhas: linhas.length, resumo: resumo(linhas), arquivo: createHash('sha256').update(gz).digest('hex') }; }
  await c.query('COMMIT');
} finally { await c.end(); }
const img = path.resolve(root, process.env.STORAGE_DIR ?? '.dados/imagens'); if (existsSync(img)) { await cp(img, path.join(tmp, 'imagens'), { recursive: true }); manifesto.imagens = true; }
await writeFile(path.join(tmp, 'manifesto.json'), JSON.stringify(manifesto, null, 2)); await rename(tmp, fim);
console.log(`Cópia pronta em ${fim}\n${Object.values(manifesto.tabelas).reduce((a, t) => a + t.linhas, 0)} linhas em ${Object.keys(manifesto.tabelas).length} tabelas. Contém dados pessoais: guarde cifrada e fora deste computador.`);