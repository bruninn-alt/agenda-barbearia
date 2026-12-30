import { one, rows } from '@/server/db';
import { withAgenda } from './agenda';
import type { BookingStatus } from './bookings';
import { conflict, notFound } from './errors';

export type CustomerRow = { id: string; name: string; phone: string; email: string | null; origin: 'web' | 'manual'; visits: number; lastVisit: string | null; future: string | null };

export async function listCustomers(q: string, page: number, size = 20) {
  const list = await rows<CustomerRow & { total: number }>(
    `SELECT c.id, c.name, c.phone, c.email, c.origin, count(*) OVER ()::int AS total, v.visits, v."lastVisit", v.future
     FROM customers c CROSS JOIN LATERAL (
       SELECT count(*) FILTER (WHERE b.status = 'completed')::int AS visits, max(s.local_date) FILTER (WHERE b.status = 'completed') AS "lastVisit",
         min(s.local_date) FILTER (WHERE b.status = 'confirmed' AND b.starts_at > ag_now()) AS future
       FROM bookings b JOIN slots s ON s.id = b.slot_id WHERE b.customer_id = c.id) v
     WHERE c.merged_into IS NULL AND c.name_search LIKE '%' || replace(replace(replace(ag_normalize($1), '\\', '\\\\'), '%', '\\%'), '_', '\\_') || '%'
     ORDER BY c.name_search, c.id LIMIT $2 OFFSET $3`, [q.slice(0, 80), size, (page - 1) * size]);
  const total = list[0]?.total ?? 0;
  return { customers: list.map(({ total: _t, ...c }) => c), total, page, pages: Math.max(1, Math.ceil(total / size)) };
}

export async function customerDetail(id: string) {
  const c = await one<CustomerRow>(`SELECT id, name, phone, email, origin FROM customers WHERE id = $1 AND merged_into IS NULL`, [id]);
  if (!c) throw notFound('Cliente não encontrado.');
  const history = await rows<{ id: string; date: string; hour: number; status: BookingStatus; serviceName: string | null; servicePriceCents: number | null; origin: string }>(
    `SELECT b.id, s.local_date AS date, s.local_hour AS hour, b.status, b.service_name AS "serviceName", b.service_price_cents AS "servicePriceCents", b.origin FROM bookings b JOIN slots s ON s.id = b.slot_id WHERE b.customer_id = $1 ORDER BY b.starts_at DESC LIMIT 100`, [id]);
  // Coincidência de telefone é só um aviso para conferência. Nada é unido sem ação do barbeiro.
  const same = await rows<{ id: string; name: string; origin: string }>('SELECT id, name, origin FROM customers WHERE phone = $1 AND id <> $2 AND merged_into IS NULL ORDER BY created_at LIMIT 10', [c.phone, id]);
  return { ...c, history, samePhone: same };
}

/** Une uma ficha manual a um cadastro web depois da conferência do barbeiro. Fica auditado. */
export const linkManual = (manualId: string, webId: string, proof: string) => withAgenda(async ({ tx, touch, today }) => {
  const list = (await tx.query<{ id: string; origin: string; account_id: string | null; phone: string }>('SELECT id, origin, account_id, phone FROM customers WHERE id = ANY($1::uuid[]) AND merged_into IS NULL ORDER BY id FOR UPDATE', [[manualId, webId]])).rows;
  const m = list.find((c) => c.id === manualId), w = list.find((c) => c.id === webId);
  if (!m || !w) throw notFound('Cliente não encontrado.');
  if (m.account_id || m.origin !== 'manual' || !w.account_id) throw conflict('vinculo_invalido', 'Vincule uma ficha manual a um cadastro com conta.');
  if ((await tx.query(`SELECT 1 FROM bookings WHERE customer_id = ANY($1::uuid[]) AND status = 'confirmed' AND starts_at > ag_now()`, [[manualId, webId]])).rowCount! > 1) throw conflict('ja_tem_reserva', 'Os dois cadastros têm reserva futura. Resolva uma delas antes.');
  await tx.query(`UPDATE outbox SET status = 'cancelled', last_error = 'ficha vinculada', updated_at = now() WHERE status = 'pending' AND booking_id IN (SELECT id FROM bookings WHERE customer_id = $1)`, [manualId]);
  await tx.query(`UPDATE consents SET revoked_at = now(), revoked_origin = 'ficha_vinculada' WHERE customer_id = $1 AND revoked_at IS NULL`, [manualId]);
  await tx.query('UPDATE bookings SET customer_id = $2, updated_at = now() WHERE customer_id = $1', [manualId, webId]);
  await tx.query('UPDATE customers SET merged_into = $2, updated_at = now() WHERE id = $1', [manualId, webId]);
  await tx.query(`INSERT INTO audit_log (actor, action, entity, entity_id, detail) VALUES ('owner', 'vincular_ficha', 'customer', $1, $2)`, [manualId, { para: webId, conferencia: proof }]);
  touch(today);
});

export const findByPhone = (phone: string) => rows<{ id: string; name: string; origin: string }>('SELECT id, name, origin FROM customers WHERE phone = $1 AND merged_into IS NULL ORDER BY (account_id IS NOT NULL) DESC, created_at LIMIT 5', [phone]);
