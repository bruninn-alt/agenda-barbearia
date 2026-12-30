import type { MetadataRoute } from 'next';
import { appUrl } from '@/server/auth';

export const dynamic = 'force-dynamic';
export default function sitemap(): MetadataRoute.Sitemap { return ['', '/reservar', '/privacidade'].map((p) => ({ url: `${appUrl()}${p || '/'}` })); }
