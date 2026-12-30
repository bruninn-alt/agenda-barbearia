import { one } from '@/server/db';
import { json, publicRoute } from '@/server/http';

export const GET = publicRoute(async () => { await one('SELECT 1'); return json({ ok: true }); });