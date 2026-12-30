import type { PoolClient } from 'pg';
import { one, rows, transaction } from '@/server/db';
import { dateLong, hourLabel, isMobile } from '@/lib/time';
import { AppError, invalid } from './errors';
import type { Sender } from '@/server/whatsapp';

export const CONSENT_VERSION = '2026-12-v1';
export const CONSENT_TEXT = 'Quero receber lembretes deste e dos próximos atendimentos pelo WhatsApp da Casa Modelo Barbearia. Sem propaganda. Posso sair quando quiser, em Minha conta ou respondendo SAIR.';

// ---------- Adesão ----------
export async function grantConsent(tx: PoolClient, customerId: string, phone: string, origin: 'conta' | 'reserva' | 'balcao' | 'telefone') {
  if (!isMobile(phone)) throw invalid('celular_necessario', 'Lembretes precisam de um celular com DDD.');
  await tx.query(`UPDATE consents SET revoked_at = now(), revoked_origin = 'numero_alterado' WHERE customer_id = $1 AND revoked_at IS NULL AND destination <> $2`, [customerId, phone]);
  await tx.query(`INSERT INTO consents (customer_id, destination, origin, text_version) VALUES ($1, $2, $3, $4) ON CONFLICT (customer_id, purpose, channel) WHERE revoked_at IS NULL DO NOTHING`, [customerId, phone, origin, CONSENT_VERSION]);
}
export async function revokeConsent(tx: PoolClient, customerIds: string[], origin: string) {
  if (!customerIds.length) return;
  await tx.query('UPDATE consents SET revoked_at = now(), revoked_origin = $2 WHERE customer_id = ANY($1::uuid[]) AND revoked_at IS NULL', [customerIds, origin]);
  await tx.query(`UPDATE outbox SET status = 'cancelled', last_error = 'adesão retirada', updated_at = now() WHERE status IN ('pending', 'reconciling') AND booking_id IN (SELECT id FROM bookings WHERE customer_id = ANY($1::uuid[]))`, [customerIds]);
}
export function setMyReminders(accountId: string, enabled: boolean, origin: 'conta' | 'reserva') {
  return transaction(async (tx) => {
    const c = (await tx.query<{ id: string; phone: string }>('SELECT id, phone FROM customers WHERE account_id = $1 FOR UPDATE', [accountId])).rows[0];
    if (!c) throw new AppError(403, 'cadastro_incompleto', 'Complete seu cadastro.');
    if (!enabled) await revokeConsent(tx, [c.id], origin);
    else {
      await grantConsent(tx, c.id, c.phone, origin);
      for (const b of (await tx.query<{ id: string }>(`SELECT id FROM bookings WHERE customer_id = $1 AND status = 'confirmed' AND starts_at > ag_now()`, [c.id])).rows) await scheduleReminders(tx, b.id);
    }
  });
}
export const myReminders = async (accountId: string) => Boolean(await one('SELECT 1 FROM consents k JOIN customers c ON c.id = k.customer_id AND c.phone = k.destination WHERE c.account_id = $1 AND k.revoked_at IS NULL', [accountId]));

// ---------- Fila transacional ----------
export async function scheduleReminders(tx: PoolClient, bookingId: string) {
  // Chave única por reserva, versão e janela. Janelas já passadas são ignoradas.
  await tx.query(
    `INSERT INTO outbox (kind, booking_id, booking_version, window_hours, run_at)
     SELECT 'whatsapp_lembrete', b.id, b.version, h, b.starts_at - make_interval(hours => h)
     FROM bookings b JOIN consents k ON k.customer_id = b.customer_id AND k.revoked_at IS NULL AND k.destination = b.contact_phone
       CROSS JOIN settings st CROSS JOIN LATERAL unnest(st.reminder_hours) h
     WHERE b.id = $1 AND b.status = 'confirmed' AND st.reminders_enabled AND b.starts_at - make_interval(hours => h) > ag_now()
     ON CONFLICT (booking_id, booking_version, window_hours) DO UPDATE SET status = 'pending', last_error = NULL, updated_at = now() WHERE outbox.status = 'cancelled' AND outbox.attempts = 0`, [bookingId]);
}
export const cancelReminders = (tx: PoolClient, bookingId: string, why: string) =>
  tx.query(`UPDATE outbox SET status = 'cancelled', last_error = $2, updated_at = now() WHERE booking_id = $1 AND status IN ('pending', 'reconciling')`, [bookingId, why]);

const MAX_ATTEMPTS = 5; const RECONCILE_MIN = 10; const LATE_MIN = 60;
type Task = { id: string; booking_id: string; booking_version: number; window_hours: number; run_at: Date; attempts: number; previous: string };

export async function claimTask(): Promise<Task | null> {
  // Processamento interrompido no meio do envio é resultado incerto: espera conciliação em vez de repetir.
  await rows(`UPDATE outbox SET status = 'reconciling', locked_until = NULL, run_at = ag_now() + make_interval(mins => $1), last_error = 'processo interrompido durante o envio', updated_at = now() WHERE status = 'processing' AND locked_until < ag_now()`, [RECONCILE_MIN]);
  return one<Task>(
    `UPDATE outbox o SET status = 'processing', attempts = attempts + 1, locked_until = ag_now() + interval '60 seconds', updated_at = now()
     FROM (SELECT id, status AS previous FROM outbox WHERE status IN ('pending', 'reconciling') AND run_at <= ag_now() ORDER BY run_at FOR UPDATE SKIP LOCKED LIMIT 1) q
     WHERE o.id = q.id RETURNING o.id, o.booking_id, o.booking_version, o.window_hours, o.run_at, o.attempts, q.previous`);
}

export async function processNext(sender: Sender): Promise<'vazio' | 'enviado' | 'descartado' | 'adiado' | 'falhou'> {
  const t = await claimTask(); if (!t) return 'vazio';
  const done = (status: string, error: string | null) => rows(`UPDATE outbox SET status = $2, last_error = $3, locked_until = NULL, updated_at = now() WHERE id = $1 AND status = 'processing'`, [t.id, status, error]);
  // Reserva, versão, adesão e destino são relidos imediatamente antes do envio.
  const b = await one<{ name: string; phone: string; date: string; hour: number }>(
    `SELECT b.contact_name AS name, k.destination AS phone, s.local_date AS date, s.local_hour AS hour
     FROM bookings b JOIN slots s ON s.id = b.slot_id JOIN customers c ON c.id = b.customer_id
       JOIN consents k ON k.customer_id = c.id AND k.revoked_at IS NULL AND k.destination = c.phone AND k.destination = b.contact_phone
     WHERE b.id = $1 AND b.version = $2 AND b.status = 'confirmed' AND b.starts_at > ag_now() AND b.starts_at - make_interval(hours => $3) > ag_now() - make_interval(mins => $4)`, [t.booking_id, t.booking_version, t.window_hours, LATE_MIN]);
  if (!b) { await done('cancelled', 'não se aplica mais'); return 'descartado'; }
  const r = await sender.send({ reference: t.id, to: b.phone, params: [b.name.split(' ')[0]!, dateLong(b.date), hourLabel(b.hour)] });
  if (r.kind === 'accepted') { await rows(`UPDATE outbox SET status = 'accepted', provider_message_id = $2, last_error = NULL, locked_until = NULL, updated_at = now() WHERE id = $1`, [t.id, r.id]); return 'enviado'; }
  if (r.kind === 'ambiguous' && t.attempts < 3) { await rows(`UPDATE outbox SET status = 'reconciling', run_at = ag_now() + make_interval(mins => $2), last_error = $3, locked_until = NULL, updated_at = now() WHERE id = $1`, [t.id, RECONCILE_MIN, r.error]); return 'adiado'; }
  if (r.kind === 'transient' && t.attempts < MAX_ATTEMPTS) { await rows(`UPDATE outbox SET status = 'pending', run_at = ag_now() + make_interval(secs => $2), last_error = $3, locked_until = NULL, updated_at = now() WHERE id = $1`, [t.id, 30 * 2 ** (t.attempts - 1), r.error]); return 'adiado'; }
  await done('failed', r.error); return 'falhou';
}

// ---------- Retornos do provedor ----------
const RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3, failed: 4 };
/** Celulares brasileiros podem chegar sem o nono dígito. */
export const phoneVariants = (waId: string) => { const d = waId.replace(/\D/g, ''); const v = new Set([`+${d}`]); if (/^55\d{10}$/.test(d)) v.add(`+${d.slice(0, 4)}9${d.slice(4)}`); if (/^55\d{2}9\d{8}$/.test(d)) v.add(`+${d.slice(0, 4)}${d.slice(5)}`); return [...v]; };
const OPT_OUT = /^(sair|parar|pare|stop|cancelar lembretes|nao quero|remover)$/;

export async function processWebhookEvents(limit = 50) {
  return transaction(async (tx) => {
    const list = (await tx.query<{ id: number; kind: string; payload: { id: string; status?: string; at?: number; reference?: string; from?: string; text?: string; error?: string } }>(
      'SELECT id, kind, payload FROM notification_events WHERE processed_at IS NULL ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED', [limit])).rows;
    for (const e of list) {
      const p = e.payload;
      if (e.kind === 'status' && p.status && RANK[p.status]) {
        const ref = p.reference && /^[0-9a-f-]{36}$/.test(p.reference) ? p.reference : null;
        // Fora de ordem não regride: “enviada” depois de “lida” é ignorada.
        await tx.query(
          `UPDATE outbox SET provider_message_id = coalesce(provider_message_id, $1), status = CASE WHEN $3 = 'failed' THEN 'failed' ELSE 'accepted' END, delivery_status = $3, delivery_at = to_timestamp($4), last_error = $5, updated_at = now()
           WHERE (provider_message_id = $1 OR id = $2::uuid) AND $6 > coalesce(CASE delivery_status WHEN 'sent' THEN 1 WHEN 'delivered' THEN 2 WHEN 'read' THEN 3 WHEN 'failed' THEN 4 END, 0)`, [p.id, ref, p.status, p.at ?? 0, p.error ?? null, RANK[p.status]]);
      } else if (e.kind === 'message' && p.from) {
        const said = (p.text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
        if (OPT_OUT.test(said)) await revokeConsent(tx, (await tx.query<{ customer_id: string }>('SELECT DISTINCT customer_id FROM consents WHERE destination = ANY($1) AND revoked_at IS NULL', [phoneVariants(p.from)])).rows.map((r) => r.customer_id), 'resposta_whatsapp');
      }
      await tx.query('UPDATE notification_events SET processed_at = now() WHERE id = $1', [e.id]);
    }
    return list.length;
  });
}

export async function queueState() {
  const r = await one<{ pending: number; accepted: number; delivered: number; failed: number }>(
    `SELECT count(*) FILTER (WHERE status IN ('pending', 'processing', 'reconciling'))::int AS pending, count(*) FILTER (WHERE status = 'accepted')::int AS accepted, count(*) FILTER (WHERE delivery_status IN ('delivered', 'read'))::int AS delivered, count(*) FILTER (WHERE status = 'failed')::int AS failed FROM outbox`);
  return r!;
}
