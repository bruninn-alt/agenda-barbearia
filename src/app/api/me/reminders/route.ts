import { z } from 'zod';
import { myReminders, setMyReminders } from '@/domain/reminders';
import { body, customerRoute, json } from '@/server/http';

export const PUT = customerRoute(async ({ req, me }) => { const b = await body(req, z.strictObject({ enabled: z.boolean(), origin: z.enum(['conta', 'reserva']) })); await setMyReminders(me.accountId, b.enabled, b.origin); return json({ enabled: await myReminders(me.accountId) }); });