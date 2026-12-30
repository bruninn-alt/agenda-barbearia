import { createHash, randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';
import { one, rows, type Db } from '@/server/db';
import { ensureSlot, lockedSlot, withAgenda, type AgendaTx } from './agenda';
import { AppError, conflict, invalid, notFound } from './errors';
import { cancelReminders, grantConsent, scheduleReminders } from './reminders';

export const SELF_SERVICE_LIMIT_MIN = 120;
export type BookingStatus = 'confirmed' | 'completed' | 'no_show' | 'cancelled';
export type CustomerBooking = { id: string; code: string; status: BookingStatus; version: number; startsAt: string; endsAt: string; date: string; hour: number; canChange: boolean; upcoming: boolean };
type Row = { id: string; code: string; slot_id: string; customer_id: string; starts_at: Date; status: BookingStatus; version: number; contact_name: string; contact_phone: string; origin: string };
export type Idem = { actor: string; key: string };

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => `AG-${Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;
const event = (tx: PoolClient, id: string, kind: string, actor: 'customer' | 'owner', o: { previous?: Date | null; starts?: Date | null; reason?: string | null } = {}) =>
  tx.query('INSERT INTO booking_events (booking_id, kind, actor, previous_starts_at, starts_at, reason) VALUES ($1, $2, $3, $4, $5, $6)', [id, kind, actor, o.previous ?? null, o.starts ?? null, o.reason ?? null]);

/** Mesma chave e mesmo corpo devolvem o primeiro resultado. Corpo diferente é conflito. Roda dentro do bloqueio da agenda. */
async function idempotent<T extends object>(ctx: AgendaTx, op: string, idem: Idem, body: unknown, work: () => Promise<T>): Promise<T & { replayed?: true }> {
  if (!/^[\w-]{16,100}$/.test(idem.key)) throw invalid('chave_invalida', 'Envie uma chave de repetição válida.');
  const hash = createHash('sha256').update(JSON.stringify(body)).digest('base64url');
  const seen = (await ctx.tx.query<{ request_hash: string; response: T }>('SELECT request_hash, response FROM idempotency_keys WHERE actor = $1 AND operation = $2 AND key = $3', [idem.actor, op, idem.key])).rows[0];
  if (seen) {
    if (seen.request_hash !== hash) throw conflict('chave_reutilizada', 'Esta confirmação já foi usada para outro pedido.');
    return { ...seen.response, replayed: true };
  }
  const result = await work();
  await ctx.tx.query('INSERT INTO idempotency_keys (actor, operation, key, request_hash, status_code, response) VALUES ($1, $2, $3, $4, 200, $5)', [idem.actor, op, idem.key, hash, JSON.stringify(result)]);
  return result;
}

/** Uma reserva futura confirmada por titular e por telefone. O início é comparado com o relógio do banco. */
async function assertSingleFuture(tx: PoolClient, customerId: string | null, phone: string, except: string | null, audience: 'customer' | 'owner') {
  const hit = (await tx.query<{ id: string; customer_id: string }>(
    `SELECT id, customer_id FROM bookings WHERE status = 'confirmed' AND starts_at > ag_now() AND id IS DISTINCT FROM $3::uuid
      AND (customer_id = $1::uuid OR contact_phone = $2 OR customer_id IN (SELECT id FROM customers WHERE phone = $2)) ORDER BY (customer_id = $1::uuid) DESC NULLS LAST LIMIT 1`, [customerId, phone, except])).rows[0];
  if (!hit) return;
  if (audience === 'owner') throw conflict('ja_tem_reserva', 'Já existe uma reserva futura para este cliente ou telefone.', { bookingId: hit.id });
  if (hit.customer_id === customerId) throw conflict('ja_tem_reserva', 'Você já tem um horário marcado. Veja ou remarque em Minha conta.');
  // Não revela que o telefone tem visita marcada por outra ficha.
  throw conflict('fale_com_a_barbearia', 'Não foi possível concluir pela internet. Fale com a barbearia para confirmar seu horário.');
}

async function assertBookable(ctx: AgendaTx, slotId: string, version: number | null) {
  const s = await lockedSlot(ctx.tx, slotId);
  if (s.booked) throw conflict('hora_ocupada', 'Este horário acabou de ser reservado.');
  if (s.starts_at <= ctx.now) throw conflict('hora_passada', 'Este horário já começou.');
  if (!s.enabled || s.closed) throw conflict('hora_fechada', 'Este horário não está mais disponível.');
  if (version !== null && s.version !== version) throw conflict('versao_desatualizada', 'Este horário mudou. Confira e confirme novamente.');
  return s;
}

async function insertBooking(ctx: AgendaTx, s: { id: string; starts_at: Date; local_date: string }, b: { customerId: string; origin: 'web' | 'telefone' | 'balcao'; name: string; phone: string; actor: 'customer' | 'owner' }) {
  let made: Row | undefined;
  for (let i = 0; i < 4 && !made; i++) made = (await ctx.tx.query<Row>(
    `INSERT INTO bookings (code, slot_id, starts_at, customer_id, origin, contact_name, contact_phone) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (code) DO NOTHING RETURNING *`,
    [newCode(), s.id, s.starts_at, b.customerId, b.origin, b.name, b.phone])).rows[0];
  if (!made) throw new AppError(503, 'tente_novamente', 'Não foi possível gerar o código. Tente novamente.');
  await ctx.tx.query('UPDATE slots SET version = version + 1, updated_at = now() WHERE id = $1', [s.id]);
  await event(ctx.tx, made.id, 'confirmada', b.actor, { starts: s.starts_at });
  await scheduleReminders(ctx.tx, made.id); ctx.touch(s.local_date);
  return made;
}

// ---------- Cliente ----------
export function createBooking(accountId: string, slotId: string, version: number, key: string) {
  return withAgenda((ctx) => idempotent(ctx, 'reservar', { actor: accountId, key }, { slotId, version }, async () => {
    const c = (await ctx.tx.query<{ id: string; name: string; phone: string }>('SELECT id, name, phone FROM customers WHERE account_id = $1', [accountId])).rows[0];
    if (!c) throw new AppError(403, 'cadastro_incompleto', 'Complete seu cadastro antes de reservar.');
    await assertSingleFuture(ctx.tx, c.id, c.phone, null, 'customer');
    const s = await assertBookable(ctx, slotId, version);
    const b = await insertBooking(ctx, s, { customerId: c.id, origin: 'web', name: c.name, phone: c.phone, actor: 'customer' });
    return { id: b.id, code: b.code };
  }));
}

async function ownBooking(tx: PoolClient, accountId: string, id: string) {
  const b = (await tx.query<Row & { local_date: string }>(`SELECT b.*, s.local_date FROM bookings b JOIN customers c ON c.id = b.customer_id JOIN slots s ON s.id = b.slot_id WHERE b.id = $1 AND c.account_id = $2`, [id, accountId])).rows[0];
  if (!b) throw notFound('Reserva não encontrada.');
  return b;
}
function assertSelfService(b: Row, now: Date, version: number) {
  if (b.status !== 'confirmed') throw conflict('reserva_encerrada', 'Esta reserva já foi encerrada.');
  if (b.version !== version) throw conflict('versao_desatualizada', 'Sua reserva mudou. Atualize a página.');
  // Exatamente 120 minutos ainda permite.
  if (b.starts_at.getTime() - now.getTime() < SELF_SERVICE_LIMIT_MIN * 60000) throw conflict('fora_do_prazo', 'Faltam menos de 2 horas. Fale com a barbearia para alterar.');
}
async function moveBooking(ctx: AgendaTx, b: Row & { local_date: string }, slotId: string, slotVersion: number | null, actor: 'customer' | 'owner') {
  if (slotId === b.slot_id) throw invalid('mesmo_horario', 'Escolha um horário diferente do atual.');
  const s = await assertBookable(ctx, slotId, slotVersion);
  const n = (await ctx.tx.query<Row>('UPDATE bookings SET slot_id = $2, starts_at = $3, version = version + 1, updated_at = now() WHERE id = $1 RETURNING *', [b.id, s.id, s.starts_at])).rows[0]!;
  await ctx.tx.query('UPDATE slots SET version = version + 1, updated_at = now() WHERE id = ANY($1::uuid[])', [[b.slot_id, s.id]]);
  await event(ctx.tx, b.id, 'remarcada', actor, { previous: b.starts_at, starts: s.starts_at });
  await cancelReminders(ctx.tx, b.id, 'remarcada'); await scheduleReminders(ctx.tx, b.id); ctx.touch(b.local_date); ctx.touch(s.local_date);
  return { id: n.id, code: n.code };
}
async function endBooking(ctx: AgendaTx, b: Row & { local_date: string }, status: 'completed' | 'no_show' | 'cancelled', actor: 'customer' | 'owner', o: { keepClosed?: boolean; reason?: string } = {}) {
  await ctx.tx.query('UPDATE bookings SET status = $2, version = version + 1, updated_at = now() WHERE id = $1', [b.id, status]);
  // A vaga cancelada volta sozinha se ainda for futura, habilitada e em dia aberto (ver free_slots).
  await ctx.tx.query(`UPDATE slots SET version = version + 1, updated_at = now(), enabled = enabled AND NOT $2, blocked = blocked OR $2 WHERE id = $1`, [b.slot_id, o.keepClosed ?? false]);
  await event(ctx.tx, b.id, { completed: 'concluida', no_show: 'falta', cancelled: o.keepClosed ? 'cancelada_mantida_fechada' : 'cancelada' }[status], actor, { starts: b.starts_at, reason: o.reason });
  await cancelReminders(ctx.tx, b.id, status); ctx.touch(b.local_date);
}

export const cancelOwn = (accountId: string, id: string, version: number, key: string) =>
  withAgenda((ctx) => idempotent(ctx, 'cancelar', { actor: accountId, key }, { id, version }, async () => {
    const b = await ownBooking(ctx.tx, accountId, id); assertSelfService(b, ctx.now, version); await endBooking(ctx, b, 'cancelled', 'customer'); return { id: b.id, code: b.code };
  }));
export const rescheduleOwn = (accountId: string, id: string, version: number, slotId: string, slotVersion: number, key: string) =>
  withAgenda((ctx) => idempotent(ctx, 'remarcar', { actor: accountId, key }, { id, version, slotId, slotVersion }, async () => {
    const b = await ownBooking(ctx.tx, accountId, id); assertSelfService(b, ctx.now, version);
    await assertSingleFuture(ctx.tx, b.customer_id, b.contact_phone, b.id, 'customer');
    return moveBooking(ctx, b, slotId, slotVersion, 'customer');
  }));

const PUBLIC_COLS = `b.id, b.code, b.status, b.version, b.starts_at, s.ends_at, s.local_date, s.local_hour,
  (b.status = 'confirmed' AND b.starts_at > ag_now()) AS upcoming, (b.status = 'confirmed' AND b.starts_at - ag_now() >= interval '120 minutes') AS can_change`;
type PublicRow = { id: string; code: string; status: BookingStatus; version: number; starts_at: Date; ends_at: Date; local_date: string; local_hour: number; upcoming: boolean; can_change: boolean };
const toPublic = (r: PublicRow): CustomerBooking => ({ id: r.id, code: r.code, status: r.status, version: r.version, startsAt: r.starts_at.toISOString(), endsAt: r.ends_at.toISOString(), date: r.local_date, hour: r.local_hour, upcoming: r.upcoming, canChange: r.can_change });

export async function myBookings(accountId: string, page = 1, size = 10) {
  const join = 'FROM bookings b JOIN slots s ON s.id = b.slot_id JOIN customers c ON c.id = b.customer_id WHERE c.account_id = $1';
  const up = await one<PublicRow>(`SELECT ${PUBLIC_COLS} ${join} AND b.status = 'confirmed' AND b.starts_at > ag_now() ORDER BY b.starts_at LIMIT 1`, [accountId]);
  const past = await rows<PublicRow>(`SELECT ${PUBLIC_COLS} ${join} AND NOT (b.status = 'confirmed' AND b.starts_at > ag_now()) ORDER BY b.starts_at DESC LIMIT $2 OFFSET $3`, [accountId, size + 1, (page - 1) * size]);
  return { upcoming: up ? toPublic(up) : null, history: past.slice(0, size).map(toPublic), page, more: past.length > size };
}
export async function myBooking(accountId: string, id: string) {
  const r = await one<PublicRow>(`SELECT ${PUBLIC_COLS} FROM bookings b JOIN slots s ON s.id = b.slot_id JOIN customers c ON c.id = b.customer_id WHERE c.account_id = $1 AND b.id = $2`, [accountId, id]);
  if (!r) throw notFound('Reserva não encontrada.');
  return toPublic(r);
}

// ---------- Barbeiro ----------
const adminBooking = async (tx: PoolClient, id: string, version: number) => {
  const b = (await tx.query<Row & { local_date: string }>('SELECT b.*, s.local_date FROM bookings b JOIN slots s ON s.id = b.slot_id WHERE b.id = $1', [id])).rows[0];
  if (!b) throw notFound('Reserva não encontrada.');
  if (b.version !== version) throw conflict('versao_desatualizada', 'Esta reserva mudou em outra tela. Confira o estado atual.');
  return b;
};
const assertConfirmed = (b: Row) => { if (b.status !== 'confirmed') throw conflict('reserva_encerrada', 'Esta reserva já foi encerrada e não pode ser reaberta.'); };

export function adminSetStatus(id: string, version: number, action: 'concluir' | 'falta' | 'cancelar', o: { keepClosed?: boolean; reason?: string } = {}) {
  return withAgenda(async (ctx) => {
    const b = await adminBooking(ctx.tx, id, version); assertConfirmed(b);
    if (action !== 'cancelar' && b.starts_at > ctx.now) throw conflict('ainda_nao_comecou', 'Conclua ou marque falta somente depois do início.');
    await endBooking(ctx, b, action === 'concluir' ? 'completed' : action === 'falta' ? 'no_show' : 'cancelled', 'owner', o);
  });
}
export const adminReschedule = (id: string, version: number, slotId: string, slotVersion: number) => withAgenda(async (ctx) => {
  const b = await adminBooking(ctx.tx, id, version); assertConfirmed(b);
  await assertSingleFuture(ctx.tx, b.customer_id, b.contact_phone, b.id, 'owner');
  return moveBooking(ctx, b, slotId, slotVersion, 'owner');
});
export type CounterInput = { date: string; hour: number; openClosed: boolean; name: string; phone: string; origin: 'telefone' | 'balcao'; customerId?: string | null; reminders?: boolean };
export function counterBooking(ownerId: string, input: CounterInput, key: string) {
  return withAgenda((ctx) => idempotent(ctx, 'balcao', { actor: ownerId, key }, input, async () => {
    const s = await ensureSlot(ctx.tx, input.date, input.hour);
    if (s.closed) throw conflict('dia_fechado', 'O dia está fechado. Reabra o dia antes de marcar.');
    if (!s.enabled) {
      if (!input.openClosed) throw conflict('hora_fechada', 'Esta hora está fechada. Use “Abrir e ocupar” se quiser marcar mesmo assim.');
      if (s.starts_at <= ctx.now) throw conflict('hora_passada', 'Este horário já começou.');
      await ctx.tx.query('UPDATE slots SET enabled = true, blocked = false WHERE id = $1', [s.id]);
    }
    const slot = await assertBookable(ctx, s.id, null);
    let customerId = input.customerId ?? null; let phone = input.phone; let name = input.name;
    if (customerId) {
      const c = (await ctx.tx.query<{ name: string; phone: string }>('SELECT name, phone FROM customers WHERE id = $1 AND merged_into IS NULL', [customerId])).rows[0];
      if (!c) throw notFound('Cliente não encontrado.');
      ({ name, phone } = c);
    }
    await assertSingleFuture(ctx.tx, customerId, phone, null, 'owner');
    customerId ??= (await ctx.tx.query<{ id: string }>(`INSERT INTO customers (name, phone, origin) VALUES ($1, $2, 'manual') RETURNING id`, [name, phone])).rows[0]!.id;
    if (input.reminders) await grantConsent(ctx.tx, customerId, phone, input.origin);
    const b = await insertBooking(ctx, slot, { customerId, origin: input.origin, name, phone, actor: 'owner' });
    return { id: b.id, code: b.code };
  }));
}

export async function assignService(id: string, version: number, serviceId: string | null) {
  // Não toca em vaga, duração ou disponibilidade: só congela nome e preço daquele momento.
  return withAgenda(async (ctx) => {
    const b = await adminBooking(ctx.tx, id, version);
    if (b.status === 'cancelled') throw conflict('reserva_encerrada', 'Reservas canceladas não recebem serviço.');
    const s = serviceId ? (await ctx.tx.query<{ id: string; name: string; price_cents: number }>(`SELECT id, name, price_cents FROM services WHERE id = $1 AND status = 'active'`, [serviceId])).rows[0] : null;
    if (serviceId && !s) throw notFound('Serviço não encontrado ou inativo.');
    await ctx.tx.query('UPDATE bookings SET service_id = $2, service_name = $3, service_price_cents = $4, version = version + 1, updated_at = now() WHERE id = $1', [id, s?.id ?? null, s?.name ?? null, s?.price_cents ?? null]);
    // A versão mudou por anotação interna: os lembretes já agendados continuam valendo.
    await ctx.tx.query(`UPDATE outbox SET booking_version = $2 WHERE booking_id = $1 AND status IN ('pending', 'processing')`, [id, b.version + 1]);
    ctx.touch(b.local_date);
  });
}

export type AgendaItem = { id: string; code: string; date: string; hour: number; startsAt: string; status: BookingStatus; version: number; name: string; phone: string; origin: string; serviceName: string | null; servicePriceCents: number | null; serviceId: string | null; started: boolean; web: boolean };
export async function adminAgenda(from: string, to: string, history: boolean): Promise<AgendaItem[]> {
  const list = await rows<{ id: string; code: string; local_date: string; local_hour: number; starts_at: Date; status: BookingStatus; version: number; contact_name: string; contact_phone: string; origin: string; service_name: string | null; service_price_cents: number | null; service_id: string | null; started: boolean }>(
    `SELECT b.id, b.code, s.local_date, s.local_hour, b.starts_at, b.status, b.version, b.contact_name, b.contact_phone, b.origin, b.service_name, b.service_price_cents, b.service_id, b.starts_at <= ag_now() AS started
     FROM bookings b JOIN slots s ON s.id = b.slot_id WHERE s.local_date BETWEEN $1 AND $2 AND (b.status = 'confirmed') = NOT $3 ORDER BY b.starts_at, b.created_at LIMIT 400`, [from, to, history]);
  return list.map((r) => ({ id: r.id, code: r.code, date: r.local_date, hour: r.local_hour, startsAt: r.starts_at.toISOString(), status: r.status, version: r.version, name: r.contact_name, phone: r.contact_phone, origin: r.origin, serviceName: r.service_name, servicePriceCents: r.service_price_cents, serviceId: r.service_id, started: r.started, web: r.origin === 'web' }));
}

export type DaySummary = { confirmed: number; completed: number; forecastCents: number; estimated: number; withoutValue: number; averageCents: number | null };
export async function daySummary(date: string, db?: Db): Promise<DaySummary> {
  return (await one<DaySummary>(
    `SELECT count(*) FILTER (WHERE b.status = 'confirmed')::int AS confirmed, count(*) FILTER (WHERE b.status = 'completed')::int AS completed,
      coalesce(sum(coalesce(b.service_price_cents, st.average_price_cents, 0)) FILTER (WHERE b.id IS NOT NULL), 0)::int AS "forecastCents",
      count(*) FILTER (WHERE b.id IS NOT NULL AND b.service_price_cents IS NULL AND st.average_price_cents IS NOT NULL)::int AS estimated,
      count(*) FILTER (WHERE b.id IS NOT NULL AND b.service_price_cents IS NULL AND st.average_price_cents IS NULL)::int AS "withoutValue", st.average_price_cents AS "averageCents"
     FROM settings st LEFT JOIN (SELECT b.* FROM bookings b JOIN slots s ON s.id = b.slot_id WHERE s.local_date = $1 AND b.status IN ('confirmed', 'completed')) b ON true GROUP BY st.average_price_cents`, [date], db))!;
}
