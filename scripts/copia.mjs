import { createHash } from 'node:crypto';
/** Sessões, links de acesso e caixa de teste não entram: uma restauração não pode reabrir acessos antigos. */
export const FORA = ['sessions', 'verification_tokens', 'rate_limits', 'local_messages', 'schema_migrations'];
export const resumo = (linhas) => createHash('sha256').update([...linhas].sort().join('\n')).digest('hex');
/** Tabelas em ordem de dependência, só com colunas graváveis. */
export async function tabelas(c) {
  const t = (await c.query(`SELECT c.relname AS nome, format('%I.%I', n.nspname, c.relname) AS id, (SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '') AS colunas,
    (SELECT a.attname FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attidentity <> '') AS identidade, ARRAY(SELECT r.relname::text FROM pg_constraint k JOIN pg_class r ON r.oid = k.confrelid WHERE k.conrelid = c.oid AND k.contype = 'f' AND k.confrelid <> c.oid) AS depende
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind = 'r' AND n.nspname = 'public' ORDER BY 1`)).rows;
  const saida = [], feitas = new Set(); while (saida.length < t.length) { const x = t.find((y) => !feitas.has(y.nome) && y.depende.every((d) => feitas.has(d))); if (!x) throw new Error('Dependência circular entre tabelas.'); feitas.add(x.nome); saida.push(x); } return saida;
}