import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { SendInput, SendResult } from '@/server/whatsapp';
import { customer, freshDb, key, open, setClock, sql } from '../apoio';

let provider: Server; let reply: { status: number; body: unknown; hang?: boolean } = { status: 200, body: {} }; const seen: { headers: Record<string, unknown>; body: Record<string, unknown> }[] = [];
beforeAll(async () => {
  await freshDb('mensagens');
  provider = createServer((req, res) => { let t = ''; req.on('data', (c) => (t += c)); req.on('end', () => { seen.push({ headers: req.headers, body: JSON.parse(t) }); if (reply.hang) return; res.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body)); }); });
  await new Promise<void>((ok) => provider.listen(0, '127.0.0.1', ok));
});
afterAll(() => { provider.closeAllConnections(); provider.close(); });
beforeEach(async () => { await sql('TRUNCATE outbox, booking_events, bookings, slots, days, idempotency_keys, consents, customers, notification_events, local_messages CASCADE'); await setClock('2027-01-05 07:00'); seen.length = 0; });

const D = '2027-01-08';
const load = async () => ({ ...(await import('@/domain/reminders')), ...(await import('@/domain/bookings')), ...(await import('@/server/whatsapp')) });
const fake = (...r: SendResult[]) => { const calls: SendInput[] = []; return { calls, send: async (i: SendInput) => { calls.push(i); return r[calls.length - 1] ?? { kind: 'accepted' as const, id: `m.${calls.length}` }; } }; };
const queue = () => sql<{ status: string; window_hours: number; booking_version: number; attempts: number; delivery_status: string | null }>('SELECT status, window_hours, booking_version, attempts, delivery_status FROM outbox ORDER BY booking_version, window_hours DESC');
async function booked(hour = 14, date = D) {
  const m = await load(); const [s] = await open(date, hour); const p = await customer(); await m.setMyReminders(p.account, true, 'conta');
  const b = await m.createBooking(p.account, s!.id, s!.version, key());
  return { ...m, p, b };
}

describe('lembretes', () => {
  it('envia 24h e 3h antes, uma vez cada, sem dado além do modelo', async () => {
    const { processNext } = await booked(); const f = fake();
    expect(await processNext(f)).toBe('vazio');
    await setClock('2027-01-07 14:00'); expect(await processNext(f)).toBe('enviado'); expect(await processNext(f)).toBe('vazio');
    await setClock('2027-01-08 11:00'); expect(await processNext(f)).toBe('enviado');
    expect(f.calls[0]!.params).toEqual(['Cliente', 'sexta-feira, 8 de janeiro', '14h']);
    expect((await queue()).map((q) => q.status)).toEqual(['accepted', 'accepted']);
    // Aceite do provedor não é entrega.
    expect((await queue()).every((q) => q.delivery_status === null)).toBe(true);
  });
  it('sem adesão nada é programado; reserva em cima da hora ignora janelas passadas', async () => {
    const m = await load(); const [s] = await open('2027-01-05', 9); const p = await customer(); await m.setMyReminders(p.account, true, 'reserva');
    await m.createBooking(p.account, s!.id, s!.version, key());
    expect(await queue()).toHaveLength(0);
    const [t] = await open(D, 9); const q = await customer(); await m.createBooking(q.account, t!.id, t!.version, key());
    expect(await queue()).toHaveLength(0);
  });
  it('retirar a adesão revoga tarefas futuras; voltar atrás programa de novo sem duplicar', async () => {
    const { p, processNext, setMyReminders } = await booked(); const f = fake();
    await setMyReminders(p.account, false, 'conta');
    expect((await queue()).map((q) => q.status)).toEqual(['cancelled', 'cancelled']);
    await setClock('2027-01-07 14:00'); expect(await processNext(f)).toBe('vazio');
    await setClock('2027-01-07 13:00'); await setMyReminders(p.account, true, 'conta');
    expect((await queue()).map((q) => q.status)).toEqual(['pending', 'pending']);
  });
  it('remarcar nunca avisa sobre a visita anterior', async () => {
    const { b, p, processNext, rescheduleOwn } = await booked(); const [n] = await open('2027-01-09', 16); const f = fake();
    await rescheduleOwn(p.account, b.id, 1, n!.id, n!.version, key());
    await setClock('2027-01-07 14:00'); expect(await processNext(f)).toBe('vazio');
    await setClock('2027-01-08 16:00'); expect(await processNext(f)).toBe('enviado');
    expect(f.calls).toHaveLength(1); expect(f.calls[0]!.params.slice(1)).toEqual(['sábado, 9 de janeiro', '16h']);
  });
  it('cancelar invalida; troca de telefone impede envio para o número antigo', async () => {
    const { b, cancelOwn, p, processNext } = await booked(); const f = fake();
    await cancelOwn(p.account, b.id, 1, key()); await setClock('2027-01-07 14:00'); expect(await processNext(f)).toBe('vazio');
    await setClock('2027-01-05 07:00'); const o = await booked(17);
    await sql(`UPDATE customers SET phone = '+5511900001111' WHERE id = $1`, [o.p.id]);
    await setClock('2027-01-07 17:00'); expect(await processNext(f)).toBe('descartado'); expect(f.calls).toHaveLength(0);
  });
  it('falha transitória repete com espera; ambígua concilia antes de repetir; permanente para', async () => {
    const { b, processNext, processWebhookEvents, storeWebhook } = await booked(); await setClock('2027-01-07 14:00');
    const f = fake({ kind: 'transient', error: 'HTTP 503' }, { kind: 'ambiguous', error: 'sem resposta' });
    expect(await processNext(f)).toBe('adiado'); expect(await processNext(f)).toBe('vazio');
    await setClock('2027-01-07 14:01'); expect(await processNext(f)).toBe('adiado');
    expect((await queue())[0]!.status).toBe('reconciling'); await setClock('2027-01-07 14:05'); expect(await processNext(f)).toBe('vazio');
    // O retorno do provedor chega com a referência: a mensagem saiu, então não repete.
    const id = (await sql<{ id: string }>('SELECT id FROM outbox WHERE booking_id = $1 AND window_hours = 24', [b.id]))[0]!.id;
    await storeWebhook({ entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.A', status: 'delivered', timestamp: '1799000000', biz_opaque_callback_data: id }] } }] }] });
    await processWebhookEvents(); await setClock('2027-01-07 14:30'); expect(await processNext(f)).toBe('vazio');
    expect((await queue())[0]).toMatchObject({ status: 'accepted', delivery_status: 'delivered' }); expect(f.calls).toHaveLength(2);
    await setClock('2027-01-08 11:00'); expect(await processNext(fake({ kind: 'permanent', error: 'HTTP 400' }))).toBe('falhou');
  });
  it('dois workers disputando a mesma tarefa enviam uma vez; processo morto vira conciliação', async () => {
    const { claimTask, processNext } = await booked(); await setClock('2027-01-07 14:00'); const f = fake();
    expect((await Promise.all([1, 2, 3, 4].map(() => processNext(f)))).filter((x) => x === 'enviado')).toHaveLength(1);
    await setClock('2027-01-08 11:00'); expect(await claimTask()).not.toBeNull();
    await setClock('2027-01-08 11:02'); expect(await processNext(f)).toBe('vazio');
    expect((await queue())[1]!.status).toBe('reconciling'); expect(f.calls).toHaveLength(1);
  });
});

describe('retornos do WhatsApp', () => {
  it('repetidos e fora de ordem não regridem o estado', async () => {
    const { processNext, processWebhookEvents, storeWebhook } = await booked(); await setClock('2027-01-07 14:00'); await processNext(fake({ kind: 'accepted', id: 'wamid.B' }));
    const st = (status: string) => storeWebhook({ entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.B', status, timestamp: '1799000000' }] } }] }] });
    await st('read'); await st('read'); await st('sent'); await st('delivered');
    expect(await sql('SELECT id FROM notification_events')).toHaveLength(3);
    await processWebhookEvents(); expect((await queue())[0]!.delivery_status).toBe('read');
  });
  it('resposta SAIR revoga, mesmo sem o nono dígito no número', async () => {
    const { p, processWebhookEvents, storeWebhook } = await booked(); const semNono = `55${p.phone.slice(3, 5)}${p.phone.slice(6)}`;
    await storeWebhook({ entry: [{ changes: [{ value: { messages: [{ id: 'wamid.C', from: semNono, text: { body: ' Sair ' } }] } }] }] }); await processWebhookEvents();
    expect((await queue()).every((q) => q.status === 'cancelled')).toBe(true);
    expect((await sql<{ revoked_origin: string }>('SELECT revoked_origin FROM consents'))[0]!.revoked_origin).toBe('resposta_whatsapp');
  });
  it('assinatura inválida é recusada', async () => {
    const { validSignature } = await load(); const raw = '{"a":"é"}'; const sig = `sha256=${createHmac('sha256', 'segredo').update(raw).digest('hex')}`;
    expect(validSignature(raw, sig, 'segredo')).toBe(true); expect(validSignature(`${raw} `, sig, 'segredo')).toBe(false); expect(validSignature(raw, null, 'segredo')).toBe(false); expect(validSignature(raw, 'sha256=00', 'segredo')).toBe(false);
  });
});

describe('adaptador da Cloud API contra um provedor local', () => {
  it('monta o modelo e classifica respostas', async () => {
    const { CloudSender } = await load(); const base = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;
    const s = new CloudSender({ WHATSAPP_API_VERSION: 'v27.0', WHATSAPP_PHONE_NUMBER_ID: '1', WHATSAPP_ACCESS_TOKEN: 'ficticio', WHATSAPP_TEMPLATE_NAME: 'lembrete_visita' }, base, 400);
    const go = () => s.send({ reference: 'ref-1', to: '+5511999990000', params: ['Ana', 'sexta', '14h'] });
    reply = { status: 200, body: { messages: [{ id: 'wamid.X' }] } }; expect(await go()).toEqual({ kind: 'accepted', id: 'wamid.X' });
    expect(seen[0]!.body).toMatchObject({ to: '5511999990000', type: 'template', biz_opaque_callback_data: 'ref-1', template: { name: 'lembrete_visita', language: { code: 'pt_BR' } } });
    reply = { status: 429, body: {} }; expect((await go()).kind).toBe('transient');
    reply = { status: 400, body: { error: { code: 132001 } } }; expect((await go()).kind).toBe('permanent');
    reply = { status: 500, body: {} }; expect((await go()).kind).toBe('ambiguous');
    reply = { status: 200, body: {}, hang: true }; expect((await go()).kind).toBe('ambiguous');
    expect((await new CloudSender({}, 'http://127.0.0.1:55998', 400).send({ reference: 'r', to: '+55', params: [] })).kind).toBe('transient');
  });
});
