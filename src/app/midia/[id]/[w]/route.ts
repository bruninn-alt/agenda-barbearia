import { publishedPage } from '@/domain/content';
import { ownerSession } from '@/server/auth';
import { publicRoute } from '@/server/http';
import { readImage } from '@/server/media';
import { mediaIds } from '@/lib/content';

export const GET = publicRoute(async ({ req, params }) => {
  const page = await publishedPage(); const isPublic = mediaIds(page).includes(params.id!);
  const owner = isPublic ? null : await ownerSession(req.headers);
  const data = await readImage(params.id!, Number(params.w), owner && !owner.needsSetup ? null : page);
  return new Response(new Uint8Array(data), { headers: { 'content-type': 'image/webp', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'", 'cache-control': isPublic ? 'public, max-age=86400' : 'private, no-store' } });
});