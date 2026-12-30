import { NextResponse, type NextRequest } from 'next/server';
import { destino } from '@/lib/enderecos';

/** Política de conteúdo por requisição. Scripts só com nonce; nada de domínio externo. */
export function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID()); const dev = process.env.NODE_ENV !== 'production';
  const csp = [
    `default-src 'self'`, `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? ` 'unsafe-eval'` : ''}`, dev ? `style-src 'self' 'unsafe-inline'` : `style-src 'self' 'nonce-${nonce}'`, `style-src-attr 'unsafe-inline'`,
    `img-src 'self' blob: data:`, `font-src 'self'`, `connect-src 'self'${dev ? ' ws:' : ''}`, `frame-src 'self'`, `frame-ancestors 'self'`, `form-action 'self'`, `base-uri 'none'`, `object-src 'none'`,
  ].join('; ');
  const headers = new Headers(req.headers); headers.set('x-nonce', nonce); headers.set('content-security-policy', csp);
  let caminho = req.nextUrl.pathname; try { caminho = decodeURIComponent(caminho); } catch { /* endereço malformado segue como veio */ }
  const d = destino(req.headers.get('host'), caminho, req.headers.get('sec-fetch-dest'));
  if (typeof d === 'object') return NextResponse.redirect(d.ir, { status: 307, headers: { 'cache-control': 'no-store' } });
  // Fora do lugar, a resposta é a mesma de qualquer página que não existe.
  const res = d === 'seguir' ? NextResponse.next({ request: { headers } }) : NextResponse.rewrite(new URL('/nao-encontrado', req.url), { request: { headers } }); res.headers.set('content-security-policy', csp);
  // Lido ao iniciar, não na compilação: a mesma imagem serve qualquer domínio.
  if (process.env.APP_URL?.startsWith('https://')) res.headers.set('strict-transport-security', 'max-age=31536000');
  if (d !== 'seguir') return res;
  if (/^\/(admin|minha-conta|reservar|entrar|criar-conta|redefinir-senha|verificar-email|recuperar-senha)/.test(req.nextUrl.pathname)) { res.headers.set('cache-control', 'private, no-store'); }
  if (req.nextUrl.pathname.startsWith('/admin')) res.headers.set('x-robots-tag', 'noindex, nofollow');
  return res;
}
export const config = { matcher: ['/((?!api/|_next/static|_next/image|cena/|midia/|favicon.ico|icon.svg|robots.txt|sitemap.xml).*)'] };