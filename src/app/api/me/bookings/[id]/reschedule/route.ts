import { z } from 'zod';
import { rescheduleOwn } from '@/domain/bookings';
import { body, customerRoute, idemKey, json, limit } from '@/server/http';

const schema = z.strictObject({ version: z.number().int().positive(), slotId: z.uuid(), slotVersion: z.number().int().positive() });
export const POST = customerRoute(async ({ req, me, params }) => { const b = await body(req, schema); await limit(`alterar:${me.accountId}`, 20, 600); return json({ booking: await rescheduleOwn(me.accountId, params.id!, b.version, b.slotId, b.slotVersion, idemKey(req)) }); });