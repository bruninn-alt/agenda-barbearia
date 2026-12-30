import { publishedPage, settings } from '@/domain/content';
import { json, publicRoute } from '@/server/http';

export const GET = publicRoute(async () => json({ version: (await settings()).contentVersion, page: await publishedPage() }), ['pagina', 240, 60]);