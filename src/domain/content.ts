import type { PoolClient } from 'pg';
import { z } from 'zod';
import { one, rows, transaction } from '@/server/db';
import { contentSchema, DEFAULT_CONTENT, mediaIds, type PageContent } from '@/lib/content';
import { conflict, invalid, notFound } from './errors';

export type Service = { id: string; name: string; description: string; priceCents: number; category: string; tool: Tool; status: 'draft' | 'active' | 'inactive'; example: boolean; version: number };
export const TOOLS = ['nenhuma', 'tesoura', 'maquina', 'pincel', 'navalha', 'pente'] as const;
export type Tool = (typeof TOOLS)[number];
const COLS = `id, name, description, price_cents AS "priceCents", category, tool, status, is_example AS example, version`;

export const activeServices = () => rows<Service>(`SELECT ${COLS} FROM services WHERE status = 'active' ORDER BY sort, created_at`);
export const allServices = () => rows<Service>(`SELECT ${COLS} FROM services ORDER BY sort, created_at`);

export const serviceSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome.').max(60), description: z.string().trim().max(160).default(''),
  priceCents: z.number().int().min(0).max(1_000_000), category: z.string().trim().min(2).max(40), tool: z.enum(TOOLS), status: z.enum(['draft', 'active', 'inactive']),
}).refine((s) => s.status !== 'active' || s.priceCents > 0, { path: ['priceCents'], message: 'Defina o preço antes de ativar.' });
export type ServiceInput = z.infer<typeof serviceSchema>;

export async function saveService(id: string | null, version: number, s: ServiceInput) {
  const v = [s.name, s.description, s.priceCents, s.category, s.tool, s.status];
  if (!id) return (await one<Service>(`INSERT INTO services (name, description, price_cents, category, tool, status, sort) VALUES ($1, $2, $3, $4, $5, $6, (SELECT coalesce(max(sort), 0) + 1 FROM services)) RETURNING ${COLS}`, v))!;
  const r = await one<Service>(`UPDATE services SET name = $1, description = $2, price_cents = $3, category = $4, tool = $5, status = $6, is_example = false, version = version + 1, updated_at = now() WHERE id = $7 AND version = $8 RETURNING ${COLS}`, [...v, id, version]);
  if (r) return r;
  if (await one('SELECT 1 FROM services WHERE id = $1', [id])) throw conflict('versao_desatualizada', 'Este serviço mudou em outra tela.');
  throw notFound('Serviço não encontrado.');
}
export async function orderServices(ids: string[]) {
  await transaction(async (tx) => {
    const n = (await tx.query('SELECT id FROM services FOR UPDATE')).rows.map((r: { id: string }) => r.id);
    if (n.length !== ids.length || !n.every((x) => ids.includes(x))) throw conflict('versao_desatualizada', 'A lista mudou em outra tela.');
    await tx.query('UPDATE services s SET sort = o.n FROM unnest($1::uuid[]) WITH ORDINALITY o(id, n) WHERE s.id = o.id', [ids]);
  });
}

export type Settings = { averageCents: number | null; reminderHours: number[]; remindersEnabled: boolean; contentVersion: number };
export const settings = async () => (await one<Settings>('SELECT average_price_cents AS "averageCents", reminder_hours AS "reminderHours", reminders_enabled AS "remindersEnabled", content_version AS "contentVersion" FROM settings WHERE id = 1'))!;
export async function setAverage(cents: number | null) { await rows('UPDATE settings SET average_price_cents = $1, updated_at = now() WHERE id = 1', [cents]); await rows(`SELECT pg_notify('ag_events', '{"type":"painel"}')`); }
export async function setReminderOptions(hours: number[], enabled: boolean) {
  const clean = [...new Set(hours)].sort((a, b) => b - a);
  if (!clean.length || clean.length > 3 || clean.some((h) => h < 1 || h > 72)) throw invalid('janelas_invalidas', 'Escolha de 1 a 3 avisos, entre 1h e 72h antes.');
  await rows('UPDATE settings SET reminder_hours = $1, reminders_enabled = $2, updated_at = now() WHERE id = 1', [clean, enabled]);
}

// ---------- Página: rascunho, publicada, versão anterior ----------
type Rev = { id: number; content: PageContent; updated_at: Date; published_at: Date | null };
const get = (status: string, order = '') => one<Rev>(`SELECT id, content, updated_at, published_at FROM page_revisions WHERE status = $1 ${order} LIMIT 1`, [status]);

export async function publishedPage(): Promise<PageContent> {
  const r = await get('published'); return r ? { ...DEFAULT_CONTENT, ...r.content } : DEFAULT_CONTENT;
}
export async function editorState() {
  const [draft, pub, prev] = await Promise.all([get('draft'), get('published'), get('archived', 'ORDER BY published_at DESC, id DESC')]);
  return { content: draft?.content ?? pub?.content ?? DEFAULT_CONTENT, hasDraft: Boolean(draft), draftAt: draft?.updated_at.toISOString() ?? null, publishedAt: pub?.published_at?.toISOString() ?? null, canRestore: Boolean(prev), previousAt: prev?.published_at?.toISOString() ?? null };
}
export const draftPage = async () => (await get('draft'))?.content ?? publishedPage();

async function assertMedia(tx: PoolClient, c: PageContent) {
  const ids = [...new Set(mediaIds(c))]; if (!ids.length) return;
  if ((await tx.query('SELECT id FROM media WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL', [ids])).rowCount !== ids.length) throw invalid('imagem_ausente', 'Uma das imagens não existe mais. Envie novamente.');
}
export async function saveDraft(input: unknown) {
  const c = contentSchema.parse(input);
  await transaction(async (tx) => { await assertMedia(tx, c); await tx.query(`INSERT INTO page_revisions (status, content) VALUES ('draft', $1) ON CONFLICT (status) WHERE status = 'draft' DO UPDATE SET content = excluded.content, updated_at = now()`, [JSON.stringify(c)]); });
}
export const discardDraft = () => rows(`DELETE FROM page_revisions WHERE status = 'draft'`);

async function promote(tx: PoolClient, id: number) {
  await tx.query(`UPDATE page_revisions SET status = 'archived' WHERE status = 'published'`);
  await tx.query(`UPDATE page_revisions SET status = 'published', published_at = now(), updated_at = now() WHERE id = $1`, [id]);
  const v = (await tx.query<{ content_version: number }>('UPDATE settings SET content_version = content_version + 1, updated_at = now() WHERE id = 1 RETURNING content_version')).rows[0]!.content_version;
  await tx.query(`SELECT pg_notify('ag_events', $1)`, [JSON.stringify({ type: 'content', version: v })]);
}
export const publishDraft = () => transaction(async (tx) => {
  const d = (await tx.query<Rev>(`SELECT id, content FROM page_revisions WHERE status = 'draft' FOR UPDATE`)).rows[0];
  if (!d) throw conflict('sem_rascunho', 'Não há rascunho para publicar.');
  await assertMedia(tx, contentSchema.parse(d.content)); await promote(tx, d.id);
  await tx.query(`INSERT INTO audit_log (actor, action, entity, entity_id) VALUES ('owner', 'publicar_pagina', 'page', $1)`, [d.id]);
});
/** Volta a última versão publicada. A atual passa a ser a anterior, então dá para desfazer. */
export const restorePrevious = () => transaction(async (tx) => {
  await tx.query(`SELECT id FROM page_revisions WHERE status = 'published' FOR UPDATE`);
  const p = (await tx.query<{ id: number }>(`SELECT id FROM page_revisions WHERE status = 'archived' ORDER BY published_at DESC, id DESC LIMIT 1 FOR UPDATE`)).rows[0];
  if (!p) throw conflict('sem_versao_anterior', 'Ainda não há versão anterior.');
  await promote(tx, p.id);
  await tx.query(`INSERT INTO audit_log (actor, action, entity, entity_id) VALUES ('owner', 'restaurar_pagina', 'page', $1)`, [p.id]);
});
