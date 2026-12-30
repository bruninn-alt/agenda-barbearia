import { availability } from '@/domain/agenda';
import { json, publicRoute } from '@/server/http';

export const GET = publicRoute(async ({ query }) => json(await availability(query.get('from'), Number(query.get('days') ?? 7))), ['vagas', 600, 60]);