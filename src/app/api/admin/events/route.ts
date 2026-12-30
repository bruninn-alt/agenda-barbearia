import { eventStream } from '@/server/events';
import { ownerRoute } from '@/server/http';

export const dynamic = 'force-dynamic';
export const GET = ownerRoute(async ({ req }) => eventStream(req.signal, 'owner'));