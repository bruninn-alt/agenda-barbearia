import type { NextRequest } from 'next/server';
import { failure, json } from '@/server/http';
import { storeWebhook, validSignature } from '@/server/whatsapp';

// Vem de fora do navegador: a prova de origem é a assinatura do corpo, não o cabeçalho Origin.
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams, token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === token) return new Response(q.get('hub.challenge') ?? '', { headers: { 'content-type': 'text/plain', 'x-content-type-options': 'nosniff' } });
  return json({ error: { code: 'nao_autorizado', message: 'Verificação recusada.' } }, 403);
}
export async function POST(req: NextRequest) {
  try {
    if (Number(req.headers.get('content-length') ?? 0) > 3_000_000) return json({ error: { code: 'muito_grande', message: 'Corpo muito grande.' } }, 413);
    const raw = await req.text();
    if (!validSignature(raw, req.headers.get('x-hub-signature-256'))) return json({ error: { code: 'assinatura_invalida', message: 'Assinatura inválida.' } }, 401);
    await storeWebhook(JSON.parse(raw) as Parameters<typeof storeWebhook>[0]);
    return json({ ok: true });
  } catch (e) { return e instanceof SyntaxError ? json({ error: { code: 'formato_invalido', message: 'JSON inválido.' } }, 400) : failure(e); }
}