import { z } from 'zod';
import { cancelOwn } from '@/domain/bookings';
import { body, customerRoute, idemKey, json, limit } from '@/server/http';

export const POST = customerRoute(async ({ req, me, params }) => { const b = await body(req, z.strictObject({ version: z.number().int().positive() })); await limit(`alterar:${me.accountId}`, 20, 600); return json({ booking: await cancelOwn(me.accountId, params.id!, b.version, idemKey(req)) }); });