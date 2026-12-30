import { activeServices, settings } from '@/domain/content';
import { json, publicRoute } from '@/server/http';

export const GET = publicRoute(async () => json({ version: (await settings()).contentVersion, services: (await activeServices()).map(({ id, name, description, priceCents, category, tool }) => ({ id, name, description, priceCents, category, tool })) }), ['servicos', 240, 60]);