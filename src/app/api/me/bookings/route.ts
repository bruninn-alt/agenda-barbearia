import { myBookings } from '@/domain/bookings';
import { customerRoute, json } from '@/server/http';

export const GET = customerRoute(async ({ me, query }) => json(await myBookings(me.accountId, Math.min(200, Math.max(1, Math.trunc(Number(query.get('page') ?? 1)) || 1)))));