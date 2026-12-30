import { createHmac, timingSafeEqual } from 'node:crypto';
import { one, rows } from './db';

export type SendInput = { reference: string; to: string; params: string[] };
export type SendResult = { kind: 'accepted'; id: string } | { kind: 'transient' | 'permanent' | 'ambiguous'; error: string };
export interface Sender { send(input: SendInput): Promise<SendResult> }

const REQUIRED = ['WHATSAPP_API_VERSION', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_TEMPLATE_NAME'] as const;
/** Só nomes de variáveis ausentes. Valores nunca saem do servidor. */
export function whatsappState() {
  const missing = REQUIRED.filter((k) => !process.env[k]);
  return { transport: process.env.WHATSAPP_TRANSPORT === 'cloud' ? 'cloud' as const : 'local' as const, active: process.env.WHATSAPP_TRANSPORT === 'cloud' && missing.length === 0, missing: [...missing] };
}

/** Texto do modelo a submeter para aprovação na Meta (categoria utilidade, pt_BR). */
export const TEMPLATE = 'Olá, {{1}}! Seu horário com Marco na Casa Modelo está marcado para {{2}} às {{3}}. Para consultar ou alterar, acesse Minha conta.';
export const renderTemplate = (p: string[]) => TEMPLATE.replace(/\{\{(\d)\}\}/g, (_, i: string) => p[Number(i) - 1] ?? '');

export class LocalSender implements Sender {
  async send(i: SendInput): Promise<SendResult> {
    const r = await one<{ id: number }>(`INSERT INTO local_messages (channel, destination, body, reference) VALUES ('whatsapp', $1, $2, $3) RETURNING id`, [i.to, renderTemplate(i.params), i.reference]);
    return { kind: 'accepted', id: `local.${r!.id}` };
  }
}

export class CloudSender implements Sender {
  constructor(private readonly env: Record<string, string | undefined> = process.env, private readonly base = 'https://graph.facebook.com', private readonly timeout = 10000) {}
  async send(i: SendInput): Promise<SendResult> {
    const url = `${this.base}/${this.env.WHATSAPP_API_VERSION}/${this.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST', signal: AbortSignal.timeout(this.timeout), redirect: 'error', headers: { authorization: `Bearer ${this.env.WHATSAPP_ACCESS_TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp', recipient_type: 'individual', to: i.to.replace('+', ''), type: 'template', biz_opaque_callback_data: i.reference,
          template: { name: this.env.WHATSAPP_TEMPLATE_NAME, language: { code: 'pt_BR' }, components: [{ type: 'body', parameters: i.params.map((text) => ({ type: 'text', text })) }] },
        }),
      });
    } catch (e) {
      // Sem resposta não significa recusa: a Meta pode ter aceitado. Conciliar antes de repetir.
      const code = (e as { cause?: { code?: string } }).cause?.code;
      return code === 'ECONNREFUSED' || code === 'ENOTFOUND' ? { kind: 'transient', error: `sem conexão (${code})` } : { kind: 'ambiguous', error: 'sem resposta do provedor' };
    }
    const body = (await res.json().catch(() => null)) as { messages?: { id: string }[]; error?: { code?: number } } | null;
    if (res.ok) return body?.messages?.[0]?.id ? { kind: 'accepted', id: body.messages[0].id } : { kind: 'ambiguous', error: 'resposta sem identificador' };
    const error = `HTTP ${res.status}${body?.error?.code ? ` código ${body.error.code}` : ''}`;
    if (res.status === 429 || [4, 80007, 130429, 131056].includes(body?.error?.code ?? 0) || res.status === 503) return { kind: 'transient', error };
    return res.status >= 500 ? { kind: 'ambiguous', error } : { kind: 'permanent', error };
  }
}
export const sender = (): Sender | null => { const s = whatsappState(); return s.transport === 'local' ? (process.env.NODE_ENV === 'production' && process.env.ALLOW_LOCAL_TRANSPORT !== 'true' ? null : new LocalSender()) : s.active ? new CloudSender() : null; };

export function validSignature(raw: string, header: string | null, secret = process.env.WHATSAPP_APP_SECRET) {
  if (!secret || !header?.startsWith('sha256=')) return false;
  const a = createHmac('sha256', secret).update(raw, 'utf8').digest(), b = Buffer.from(header.slice(7), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

type Hook = { entry?: { changes?: { value?: { statuses?: { id: string; status: string; timestamp?: string; biz_opaque_callback_data?: string; errors?: { code: number }[] }[]; messages?: { id: string; from?: string; text?: { body?: string }; button?: { payload?: string; text?: string }; interactive?: { button_reply?: { id?: string; title?: string } } }[] } }[] }[] };
/** Guarda só o necessário, com chave única. O worker processa depois da resposta. */
export async function storeWebhook(payload: Hook) {
  const out: [string, string, object][] = [];
  for (const e of payload.entry ?? []) for (const c of e.changes ?? []) {
    for (const s of c.value?.statuses ?? []) out.push([`status:${s.id}:${s.status}`, 'status', { id: s.id, status: s.status, at: Number(s.timestamp ?? 0), reference: s.biz_opaque_callback_data, error: s.errors?.[0] ? `código ${s.errors[0].code}` : undefined }]);
    for (const m of c.value?.messages ?? []) out.push([`mensagem:${m.id}`, 'message', { id: m.id, from: m.from, text: (m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? '').slice(0, 80) }]);
  }
  for (const [k, kind, p] of out.slice(0, 200)) await rows('INSERT INTO notification_events (dedupe_key, kind, payload) VALUES ($1, $2, $3) ON CONFLICT (dedupe_key) DO NOTHING', [k, kind, p]);
  return out.length;
}
