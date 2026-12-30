import { eventStream } from '@/server/events';
import { publicRoute } from '@/server/http';

export const dynamic = 'force-dynamic';
export const GET = publicRoute(async ({ req }) => eventStream(req.signal, 'public'), ['eventos', 120, 60]);