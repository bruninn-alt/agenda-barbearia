import type { NextRequest } from 'next/server';
import { ZodError, type ZodType } from 'zod';
import { AppError, notFound } from '@/domain/errors';
import { apiAberta, appUrl, doPainel, painelUrl } from '@/lib/enderecos';
import { customerSession, ownerSession, type CustomerSession, type OwnerSession } from './auth';
import { one } from './db';

type Ctx = { params: Promise<Record<string, string | string[]>> };
type Base = { req: NextRequest; params: Record<string, string>; ip: string; query: URLSearchParams };
type Limit = [name: string, max: number, seconds: number];

export const json = (data: unknown, status = 200, headers: HeadersInit = {}) => Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } });

/** Atrás de proxy confiável vale o último endereço acrescentado por ele. Sem proxy, o cabeçalho pode ser forjado e é ignorado. */
const clientIp = (req: NextRequest) => (process.env.TRUST_PROXY === 'true' ? req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() || 'desconhecido' : 'direto');

export async function limit(key: string, max: number, seconds: number) {
  const r = await one<{ hits: number; wait: number }>(
    `INSERT INTO rate_limits AS r (key, hits, resets_at) VALUES ($1, 1, now() + make_interval(secs => $2))
     ON CONFLICT (key) DO UPDATE SET hits = CASE WHEN r.resets_at <= now() THEN 1 ELSE r.hits + 1 END, resets_at = CASE WHEN r.resets_at <= now() THEN excluded.resets_at ELSE r.resets_at END
     RETURNING hits, ceil(extract(epoch FROM resets_at - now()))::int AS wait`, [key, seconds]);
  // Sem proxy todos chegam como "direto": o limite por endereço vira global e precisa ser mais folgado. O limite por conta não muda.
  if (r!.hits > (key.endsWith(':direto') ? max * 10 : max) * Number(process.env.RATE_LIMIT_FACTOR ?? 1)) throw new AppError(429, 'muitas_tentativas', 'Muitas tentativas. Aguarde um pouco e tente de novo.', { retryAfter: r!.wait });
}

function assertOrigin(req: NextRequest) {
  const origin = req.headers.get('origin'), site = req.headers.get('sec-fetch-site');
  if (origin !== new URL(doPainel(req.nextUrl.pathname) ? painelUrl() : appUrl()).origin || (site && site !== 'same-origin')) throw new AppError(403, 'origem_invalida', 'Origem não autorizada.');
}

export async function body<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  if (!req.headers.get('content-type')?.startsWith('application/json')) throw new AppError(400, 'formato_invalido', 'Envie os dados em JSON.');
  const text = await req.text(); if (text.length > 200_000) throw new AppError(413, 'muito_grande', 'Conteúdo muito grande.');
  let data: unknown; try { data = JSON.parse(text); } catch { throw new AppError(400, 'formato_invalido', 'JSON inválido.'); }
  return schema.parse(data);
}

export function failure(e: unknown): Response {
  if (e instanceof AppError) return json({ error: { code: e.code, message: e.message, ...e.extra } }, e.status, e.status === 429 ? { 'retry-after': String(e.extra.retryAfter ?? 60) } : {});
  if (e instanceof ZodError) {
    const fields: Record<string, string> = {}; for (const i of e.issues) fields[i.path.join('.') || '_'] ??= i.message;
    return json({ error: { code: 'dados_invalidos', message: 'Confira os campos destacados.', fields } }, 422);
  }
  const code = (e as { code?: string }).code ?? '';
  if (code === '23505') return json({ error: { code: 'conflito', message: 'Estes dados já estão em uso ou mudaram. Atualize e tente de novo.' } }, 409);
  if (code === '22P02') return json({ error: { code: 'nao_encontrado', message: 'Não encontramos este registro.' } }, 404);
  const down = /^(08|53|57P)/.test(code) || ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', '40P01', '55P03'].includes(code) || /timeout|terminated/i.test((e as Error).message ?? '');
  console.error('[api]', (e as Error).name, code || (e as Error).message?.slice(0, 160));
  return down ? json({ error: { code: 'indisponivel', message: 'Serviço indisponível no momento. Tente novamente em instantes.' } }, 503) : json({ error: { code: 'erro', message: 'Algo deu errado. Tente novamente.' } }, 500);
}

function wrap<A extends object>(guard: (req: NextRequest) => Promise<A>, handler: (c: Base & A) => Promise<Response>, limits?: Limit) {
  return async (req: NextRequest, ctx: Ctx): Promise<Response> => {
    try {
      if (!apiAberta(req.headers.get('host'), req.nextUrl.pathname)) throw notFound('Endereço não encontrado.');
      if (!['GET', 'HEAD'].includes(req.method)) assertOrigin(req);
      const ip = clientIp(req); if (limits) await limit(`${limits[0]}:${ip}`, limits[1], limits[2]);
      const extra = await guard(req);
      return await handler({ req, params: (await ctx.params) as Record<string, string>, ip, query: req.nextUrl.searchParams, ...extra });
    } catch (e) { return failure(e); }
  };
}
export const publicRoute = (h: (c: Base) => Promise<Response>, l?: Limit) => wrap(async () => ({}), h, l);
export const customerRoute = (h: (c: Base & { me: CustomerSession }) => Promise<Response>, l?: Limit) => wrap(async (req) => {
  const me = await customerSession(req.headers); if (!me) throw new AppError(401, 'entre_primeiro', 'Entre na sua conta para continuar.'); return { me };
}, h, l);
export const ownerRoute = (h: (c: Base & { me: OwnerSession }) => Promise<Response>, o: { setup?: boolean } = {}) => wrap(async (req) => {
  const me = await ownerSession(req.headers); if (!me) throw new AppError(401, 'entre_primeiro', 'Entre no painel para continuar.');
  if (me.needsSetup && !o.setup) throw new AppError(403, 'segundo_fator', 'Ative o segundo fator para usar o painel.'); return { me };
}, h);
export const idemKey = (req: NextRequest) => req.headers.get('idempotency-key') ?? '';
