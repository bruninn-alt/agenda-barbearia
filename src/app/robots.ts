import type { MetadataRoute } from 'next';
import { appUrl } from '@/server/auth';

// O endereço do painel não é citado aqui: este arquivo é público. Ele fica fora do Google por cabeçalho, em proxy.ts.
export const dynamic = 'force-dynamic';
export default function robots(): MetadataRoute.Robots { return { rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/minha-conta', '/entrar', '/criar-conta', '/redefinir-senha', '/verificar-email', '/recuperar-senha'] }, sitemap: `${appUrl()}/sitemap.xml` }; }
