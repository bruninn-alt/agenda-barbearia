import { z } from 'zod';
import { createBooking } from '@/domain/bookings';
import { body, customerRoute, idemKey, json, limit } from '@/server/http';

const schema = z.strictObject({ slotId: z.uuid(), version: z.number().int().positive() });
export const POST = customerRoute(async ({ req, me }) => {
  const b = await body(req, schema); await limit(`reservar:${me.accountId}`, 20, 600);
  const { replayed, ...booking } = await createBooking(me.accountId, b.slotId, b.version, idemKey(req));
  return json({ booking }, replayed ? 200 : 201);
});