import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { one, rows, transaction, type Db } from '@/server/db';
import { addDays, dayDiff, isDate, weekStart } from '@/lib/time';
import { conflict, invalid, notFound } from './errors';

export type FreeSlot = { id: string; date: string; hour: number; startsAt: string; version: number };
export type Availability = { timezone: 'America/Sao_Paulo'; version: number; now: string; today: string; from: string; days: { date: string; slots: FreeSlot[] }[]; freeDates: string[]; next: FreeSlot | null };
export type AdminSlot = { hour: number; state: 'fechado' | 'livre' | 'reservado' | 'passado' | 'pausado'; id: string | null; version: number; enabled: boolean; blocked: boolean; booking: { id: string; name: string } | null };

type Touch = Set<string>;
export type AgendaTx = { tx: PoolClient; now: Date; today: string; touch: (date: string) => void };

/**
 * Toda mudança de agenda passa por aqui: uma linha estável é bloqueada antes de reler horário,
 * dia, vaga e limites. Nenhuma chamada externa acontece com o bloqueio aberto.
 */
export function withAgenda<T>(work: (ctx: AgendaTx) => Promise<T>): Promise<T> {
  return transaction(async (tx) => {
    await tx.query('SELECT version FROM agenda_lock WHERE id = 1 FOR UPDATE');
    const clock = (await tx.query<{ now: Date; today: string }>(`SELECT ag_now() AS now, (ag_now() AT TIME ZONE 'America/Sao_Paulo')::date AS today`)).rows[0]!;
    const touched: Touch = new Set();
    const result = await work({ tx, now: clock.now, today: clock.today, touch: (d) => touched.add(d) });
    if (touched.size) {
      const v = (await tx.query<{ version: number }>('UPDATE agenda_lock SET version = version + 1 WHERE id = 1 RETURNING version')).rows[0]!.version;
      // Entregue pelo PostgreSQL somente depois do COMMIT. Só datas e versão.
      await tx.query(`SELECT pg_notify('ag_events', $1)`, [JSON.stringify({ type: 'agenda', dates: [...touched].sort().slice(0, 60), version: v })]);
    }
    return result;
  });
}

const freeRow = (r: { id: string; local_date: string; local_hour: number; starts_at: Date; version: number }): FreeSlot => ({ id: r.id, date: r.local_date, hour: r.local_hour, startsAt: r.starts_at.toISOString(), version: r.version });

export async function availability(from: string | null, days: number, db?: Db): Promise<Availability> {
  if (from !== null && !isDate(from)) throw invalid('data_invalida', 'Data inválida.');
  if (!Number.isInteger(days) || days < 1 || days > 14) throw invalid('janela_invalida', 'Consulte de 1 a 14 dias por vez.');
  // Uma única instrução: versão, relógio e vagas pertencem ao mesmo instante do banco.
  const r = (await one<{ now: Date; today: string; version: number; slots: { id: string; local_date: string; local_hour: number; starts_at: string; version: number }[] }>(
    `SELECT ag_now() AS now, (ag_now() AT TIME ZONE 'America/Sao_Paulo')::date AS today, (SELECT version FROM agenda_lock WHERE id = 1) AS version,
      (SELECT coalesce(json_agg(f ORDER BY f.starts_at), '[]') FROM (SELECT id, local_date, local_hour, starts_at, version FROM free_slots ORDER BY starts_at LIMIT 1500) f) AS slots`, [], db))!;
  const all = r.slots.map((s) => freeRow({ ...s, starts_at: new Date(s.starts_at) }));
  const start = from && from >= r.today ? from : r.today;
  if (dayDiff(r.today, start) > 370) throw invalid('janela_invalida', 'Data muito distante.');
  const list = Array.from({ length: days }, (_, i) => addDays(start, i));
  return {
    timezone: 'America/Sao_Paulo', version: r.version, now: r.now.toISOString(), today: r.today, from: start,
    days: list.map((date) => ({ date, slots: all.filter((s) => s.date === date) })),
    freeDates: [...new Set(all.map((s) => s.date))].slice(0, 90), next: all[0] ?? null,
  };
}

// ---------- Painel: horários ----------
export async function ensureSlot(tx: PoolClient, date: string, hour: number) {
  await tx.query('INSERT INTO days (local_date) VALUES ($1) ON CONFLICT DO NOTHING', [date]);
  await tx.query(
    `INSERT INTO slots (local_date, local_hour, starts_at, ends_at)
     SELECT $1::date, $2::int, t, t + interval '60 minutes' FROM (SELECT ($1::date + make_interval(hours => $2::int)) AT TIME ZONE 'America/Sao_Paulo' AS t) x
     ON CONFLICT (local_date, local_hour) DO NOTHING`, [date, hour]);
  return (await tx.query<{ id: string; starts_at: Date; enabled: boolean; blocked: boolean; version: number; closed: boolean }>(
    `SELECT s.id, s.starts_at, s.enabled, s.blocked, s.version, d.closed FROM slots s JOIN days d USING (local_date) WHERE s.local_date = $1 AND s.local_hour = $2`, [date, hour])).rows[0]!;
}
const bumpDay = (tx: PoolClient, date: string) => tx.query('UPDATE days SET version = version + 1, updated_at = now() WHERE local_date = $1', [date]);

export async function adminDay(date: string, db?: Db) {
  if (!isDate(date)) throw invalid('data_invalida', 'Data inválida.');
  const head = (await one<{ now: Date; today: string; hour: number; closed: boolean | null; version: number | null; agenda: number }>(
    `SELECT ag_now() AS now, (ag_now() AT TIME ZONE 'America/Sao_Paulo')::date AS today, extract(hour FROM ag_now() AT TIME ZONE 'America/Sao_Paulo')::int AS hour, d.closed, d.version, (SELECT version FROM agenda_lock WHERE id = 1) AS agenda
     FROM (SELECT 1) x LEFT JOIN days d ON d.local_date = $1`, [date], db))!;
  const found = await rows<{ id: string; local_hour: number; starts_at: Date; enabled: boolean; blocked: boolean; version: number; booking_id: string | null; name: string | null }>(
    `SELECT s.id, s.local_hour, s.starts_at, s.enabled, s.blocked, s.version, b.id AS booking_id, b.contact_name AS name
     FROM slots s LEFT JOIN bookings b ON b.slot_id = s.id AND b.status = 'confirmed' WHERE s.local_date = $1`, [date], db);
  const by = new Map(found.map((s) => [s.local_hour, s])); const closed = head.closed ?? false;
  const slots: AdminSlot[] = Array.from({ length: 24 }, (_, hour) => {
    const s = by.get(hour); const past = date < head.today || (date === head.today && hour <= head.hour);
    const booking = s?.booking_id ? { id: s.booking_id, name: s.name! } : null;
    return { hour, id: s?.id ?? null, version: s?.version ?? 0, enabled: s?.enabled ?? false, blocked: s?.blocked ?? false, booking, state: booking ? 'reservado' : past ? 'passado' : s?.enabled ? (closed ? 'pausado' : 'livre') : 'fechado' };
  });
  return { date, today: head.today, now: head.now.toISOString(), closed, dayVersion: head.version ?? 0, version: head.agenda, slots };
}

export async function weekSummary(from: string) {
  if (!isDate(from)) throw invalid('data_invalida', 'Data inválida.');
  return rows<{ date: string; open: number; booked: number; closed: boolean }>(
    `SELECT g::date AS date, coalesce(d.closed, false) AS closed,
      (SELECT count(*)::int FROM free_slots f WHERE f.local_date = g::date) AS open,
      (SELECT count(*)::int FROM bookings b JOIN slots s ON s.id = b.slot_id WHERE s.local_date = g::date AND b.status = 'confirmed') AS booked
     FROM generate_series($1::date, $1::date + 13, interval '1 day') g LEFT JOIN days d ON d.local_date = g::date ORDER BY 1`, [from]);
}

export function setSlot(input: { date: string; hour: number; open: boolean; version: number }) {
  return withAgenda(async ({ tx, now, today, touch }) => {
    if (!isDate(input.date) || dayDiff(today, input.date) > 366) throw invalid('data_invalida', 'Escolha uma data nos próximos 12 meses.');
    const existed = (await tx.query('SELECT 1 FROM slots WHERE local_date = $1 AND local_hour = $2', [input.date, input.hour])).rowCount;
    const s = await ensureSlot(tx, input.date, input.hour);
    if (s.starts_at <= now) throw conflict('hora_passada', 'Este horário já começou.');
    if (existed && s.version !== input.version) throw conflict('versao_desatualizada', 'Este horário mudou em outra tela. Confira o estado atual.');
    if (s.closed) throw conflict('dia_fechado', 'O dia está fechado. Reabra o dia antes de publicar horas.');
    if ((await tx.query(`SELECT 1 FROM bookings WHERE slot_id = $1 AND status = 'confirmed'`, [s.id])).rowCount) throw conflict('hora_reservada', 'Há uma reserva neste horário. Resolva pela Agenda.');
    // Fechar é um ato explícito do dono: fica bloqueado e nenhuma cópia ou reabertura desfaz.
    await tx.query('UPDATE slots SET enabled = $2, blocked = NOT $2, version = version + 1, updated_at = now() WHERE id = $1', [s.id, input.open]);
    await bumpDay(tx, input.date); touch(input.date);
    await tx.query(`INSERT INTO audit_log (actor, action, entity, entity_id, detail) VALUES ('owner', $1, 'slot', $2, $3)`, [input.open ? 'abrir_hora' : 'fechar_hora', s.id, { date: input.date, hour: input.hour }]);
  });
}

export async function reopenPreview(date: string) {
  const day = await adminDay(date);
  const back = day.slots.filter((s) => s.state === 'pausado').map((s) => s.hour);
  return { date, dayVersion: day.dayVersion, closed: day.closed, reopen: back, keptClosed: day.slots.filter((s) => s.blocked && s.state !== 'passado').map((s) => s.hour), booked: day.slots.filter((s) => s.booking).map((s) => ({ hour: s.hour, name: s.booking!.name })) };
}

export function setDayClosed(input: { date: string; closed: boolean; dayVersion: number }) {
  return withAgenda(async ({ tx, today, touch }) => {
    if (!isDate(input.date) || input.date < today || dayDiff(today, input.date) > 366) throw invalid('data_invalida', 'Escolha hoje ou uma data futura.');
    const made = (await tx.query('INSERT INTO days (local_date) VALUES ($1) ON CONFLICT DO NOTHING', [input.date])).rowCount;
    const d = (await tx.query<{ closed: boolean; version: number }>('SELECT closed, version FROM days WHERE local_date = $1', [input.date])).rows[0]!;
    if (!made && d.version !== input.dayVersion) throw conflict('versao_desatualizada', 'O dia mudou em outra tela. Confira novamente.');
    if (d.closed !== input.closed) {
      await tx.query('UPDATE days SET closed = $2, version = version + 1, updated_at = now() WHERE local_date = $1', [input.date, input.closed]); touch(input.date);
      await tx.query(`INSERT INTO audit_log (actor, action, entity, entity_id) VALUES ('owner', $1, 'day', $2)`, [input.closed ? 'fechar_dia' : 'reabrir_dia', input.date]);
    }
    const kept = (await tx.query<{ id: string; hour: number; name: string }>(`SELECT b.id, s.local_hour AS hour, b.contact_name AS name FROM bookings b JOIN slots s ON s.id = b.slot_id WHERE s.local_date = $1 AND b.status = 'confirmed' ORDER BY 2`, [input.date])).rows;
    return { closed: input.closed, bookings: kept };
  });
}

// ---------- Copiar dia ou semana ----------
export type CopyPlan = { items: { source: string; target: string; open: number[]; alreadyOpen: number[]; keptClosed: number[]; booked: number[]; past: number[]; skipped: 'origem_fechada' | 'destino_fechado' | null }[]; total: number; fingerprint: string };

async function planCopy(db: Db, mode: 'dia' | 'semana', source: string, target: string): Promise<CopyPlan> {
  if (!isDate(source) || !isDate(target)) throw invalid('data_invalida', 'Data inválida.');
  const [s0, t0, n] = mode === 'semana' ? [weekStart(source), weekStart(target), 7] : [source, target, 1];
  if (s0 === t0) throw invalid('mesmo_destino', 'Escolha um destino diferente da origem.');
  const pairs = Array.from({ length: n }, (_, i) => [addDays(s0, i), addDays(t0, i)] as const); const dates = pairs.flat();
  const clock = (await one<{ hour: number; today: string }>(`SELECT extract(hour FROM ag_now() AT TIME ZONE 'America/Sao_Paulo')::int AS hour, (ag_now() AT TIME ZONE 'America/Sao_Paulo')::date AS today`, [], db))!;
  if (dayDiff(clock.today, pairs[0]![1]) > 366) throw invalid('data_invalida', 'Escolha um destino nos próximos 12 meses.');
  const days = await rows<{ local_date: string; closed: boolean; version: number }>('SELECT local_date, closed, version FROM days WHERE local_date = ANY($1::date[]) ORDER BY 1', [dates], db);
  const slots = await rows<{ local_date: string; local_hour: number; enabled: boolean; blocked: boolean; booked: boolean; version: number }>(
    `SELECT local_date, local_hour, enabled, blocked, version, EXISTS (SELECT 1 FROM bookings b WHERE b.slot_id = s.id AND b.status = 'confirmed') AS booked FROM slots s WHERE local_date = ANY($1::date[]) ORDER BY 1, 2`, [dates], db);
  const closed = new Map(days.map((d) => [d.local_date, d.closed]));
  const items = pairs.map(([src, dst]) => {
    const item: CopyPlan['items'][number] = { source: src, target: dst, open: [], alreadyOpen: [], keptClosed: [], booked: [], past: [], skipped: closed.get(src) ? 'origem_fechada' : closed.get(dst) ? 'destino_fechado' : null };
    if (item.skipped) return item;
    // Conta a hora originalmente habilitada, mesmo que tenha recebido reserva. Clientes nunca são copiados.
    for (const s of slots.filter((x) => x.local_date === src && x.enabled)) {
      const d = slots.find((x) => x.local_date === dst && x.local_hour === s.local_hour);
      if (d?.booked) item.booked.push(s.local_hour); else if (d?.blocked) item.keptClosed.push(s.local_hour); else if (d?.enabled) item.alreadyOpen.push(s.local_hour);
      else if (dst < clock.today || (dst === clock.today && s.local_hour <= clock.hour)) item.past.push(s.local_hour); else item.open.push(s.local_hour);
    }
    return item;
  });
  const fingerprint = createHash('sha256').update(JSON.stringify([mode, s0, t0, days, slots, items])).digest('base64url');
  return { items, total: items.reduce((a, i) => a + i.open.length, 0), fingerprint };
}
export const previewCopy = (mode: 'dia' | 'semana', source: string, target: string) => transaction((tx) => planCopy(tx, mode, source, target));

export function applyCopy(mode: 'dia' | 'semana', source: string, target: string, fingerprint: string) {
  return withAgenda(async ({ tx, touch }) => {
    const plan = await planCopy(tx, mode, source, target);
    if (plan.fingerprint !== fingerprint) throw conflict('previa_antiga', 'A agenda mudou depois da prévia. Confira a nova prévia antes de copiar.');
    for (const item of plan.items) {
      if (!item.open.length) continue;
      for (const hour of item.open) { const s = await ensureSlot(tx, item.target, hour); await tx.query('UPDATE slots SET enabled = true, version = version + 1, updated_at = now() WHERE id = $1', [s.id]); }
      await bumpDay(tx, item.target); touch(item.target);
    }
    await tx.query(`INSERT INTO audit_log (actor, action, entity, detail) VALUES ('owner', 'copiar_horarios', 'agenda', $1)`, [{ mode, source, target, total: plan.total }]);
    return { opened: plan.total };
  });
}

export async function lockedSlot(tx: PoolClient, id: string) {
  const s = (await tx.query<{ id: string; local_date: string; local_hour: number; starts_at: Date; enabled: boolean; version: number; closed: boolean; booked: boolean }>(
    `SELECT s.id, s.local_date, s.local_hour, s.starts_at, s.enabled, s.version, d.closed, EXISTS (SELECT 1 FROM bookings b WHERE b.slot_id = s.id AND b.status = 'confirmed') AS booked
     FROM slots s JOIN days d USING (local_date) WHERE s.id = $1`, [id])).rows[0];
  if (!s) throw notFound('Este horário não está mais na agenda.');
  return s;
}
