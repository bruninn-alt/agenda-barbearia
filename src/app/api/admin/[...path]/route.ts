import { z } from 'zod';
import { addDays, isDate, normalizePhone } from '@/lib/time';
import { adminDay, applyCopy, availability, previewCopy, reopenPreview, setDayClosed, setSlot, weekSummary } from '@/domain/agenda';
import { adminAgenda, adminReschedule, adminSetStatus, assignService, counterBooking, daySummary } from '@/domain/bookings';
import { allServices, discardDraft, editorState, orderServices, publishDraft, restorePrevious, saveDraft, saveService, serviceSchema, setAverage, setReminderOptions, settings } from '@/domain/content';
import { customerDetail, findByPhone, linkManual, listCustomers } from '@/domain/customers';
import { AppError, invalid, notFound } from '@/domain/errors';
import { queueState } from '@/domain/reminders';
import type { OwnerSession } from '@/server/auth';
import { body, idemKey, json, ownerRoute } from '@/server/http';
import { storeImage } from '@/server/media';
import { whatsappState } from '@/server/whatsapp';
import type { NextRequest } from 'next/server';

type Call = { req: NextRequest; me: OwnerSession; query: URLSearchParams; id: string };
const version = z.number().int().min(0); const date = z.string().refine(isDate, 'Data inválida.'); const hour = z.number().int().min(0).max(23);
const copy = z.strictObject({ mode: z.enum(['dia', 'semana']), source: date, target: date });
const phoneField = (raw: string) => { const p = normalizePhone(raw); if (!p) throw invalid('telefone_invalido', 'Informe o telefone com DDD.'); return p; };

// Tabela única: tudo aqui passa pelo guarda do dono antes de ser alcançado.
const routes: Record<string, (c: Call) => Promise<unknown>> = {
  'GET agenda': async ({ query }) => {
    const day = await adminDay(query.get('from') ?? (await availability(null, 1)).today); const from = day.date, to = query.get('to') ?? from;
    if (!isDate(to) || to < from || to > addDays(from, 62)) throw invalid('janela_invalida', 'Escolha um período de até 62 dias.');
    return { today: day.today, now: day.now, version: day.version, from, to, items: await adminAgenda(from, to, query.get('historico') === '1'), summary: await daySummary(from) };
  },
  'POST reservas': async ({ req, me }) => {
    const b = await body(req, z.strictObject({ date, hour, openClosed: z.boolean(), name: z.string().trim().min(2, 'Informe o nome.').max(80), phone: z.string(), origin: z.enum(['telefone', 'balcao']), customerId: z.uuid().nullable().default(null), reminders: z.boolean().default(false) }));
    return counterBooking(me.accountId, { ...b, phone: phoneField(b.phone) }, idemKey(req));
  },
  'POST reservas/:id/status': async ({ req, id }) => { const b = await body(req, z.strictObject({ version, action: z.enum(['concluir', 'falta', 'cancelar']), keepClosed: z.boolean().default(false), reason: z.string().trim().max(200).optional() })); await adminSetStatus(id, b.version, b.action, b); },
  'POST reservas/:id/remarcar': async ({ req, id }) => { const b = await body(req, z.strictObject({ version, slotId: z.uuid(), slotVersion: version })); return adminReschedule(id, b.version, b.slotId, b.slotVersion); },
  'POST reservas/:id/servico': async ({ req, id }) => { const b = await body(req, z.strictObject({ version, serviceId: z.uuid().nullable() })); await assignService(id, b.version, b.serviceId); },
  'GET telefone': async ({ query }) => ({ customers: await findByPhone(phoneField(query.get('numero') ?? '')) }),
  'GET horarios': async ({ query }) => { const day = await adminDay(query.get('date') ?? (await availability(null, 1)).today); return { day, week: await weekSummary(query.get('semana') ?? day.date) }; },
  'POST horarios/vaga': async ({ req }) => { const b = await body(req, z.strictObject({ date, hour, open: z.boolean(), version })); await setSlot(b); return { day: await adminDay(b.date) }; },
  'POST horarios/dia': async ({ req }) => { const b = await body(req, z.strictObject({ date, closed: z.boolean(), dayVersion: version })); return { ...(await setDayClosed(b)), day: await adminDay(b.date) }; },
  'GET horarios/reabrir': ({ query }) => reopenPreview(query.get('date') ?? ''),
  'POST horarios/copia/previa': async ({ req }) => { const b = await body(req, copy); return previewCopy(b.mode, b.source, b.target); },
  'POST horarios/copia': async ({ req }) => { const b = await body(req, copy.extend({ fingerprint: z.string().max(100) })); return applyCopy(b.mode, b.source, b.target, b.fingerprint); },
  'GET servicos': async () => ({ services: await allServices(), averageCents: (await settings()).averageCents }),
  'POST servicos': async ({ req }) => saveService(null, 0, await body(req, serviceSchema)),
  'PUT servicos/ordem': async ({ req }) => { await orderServices((await body(req, z.strictObject({ ids: z.array(z.uuid()).max(200) }))).ids); },
  'PUT servicos/media': async ({ req }) => { await setAverage((await body(req, z.strictObject({ cents: z.number().int().min(0).max(1_000_000).nullable() }))).cents); },
  'PUT servicos/:id': async ({ req, id }) => { const b = await body(req, z.strictObject({ version, service: serviceSchema })); return saveService(id, b.version, b.service); },
  'GET pagina': async () => { const s = await settings(); return { ...(await editorState()), whatsapp: whatsappState(), queue: await queueState(), reminderHours: s.reminderHours, remindersEnabled: s.remindersEnabled }; },
  'PUT pagina': async ({ req }) => { await saveDraft(await body(req, z.unknown())); return editorState(); },
  'DELETE pagina': async () => { await discardDraft(); return editorState(); },
  'POST pagina/publicar': async () => { await publishDraft(); return editorState(); },
  'POST pagina/restaurar': async () => { await restorePrevious(); return editorState(); },
  'PUT pagina/lembretes': async ({ req }) => { const b = await body(req, z.strictObject({ hours: z.array(z.number().int()).max(5), enabled: z.boolean() })); await setReminderOptions(b.hours, b.enabled); },
  'POST pagina/imagem': async ({ req }) => { if (Number(req.headers.get('content-length') ?? 0) > 12 * 1024 * 1024) throw new AppError(413, 'imagem_grande', 'Envie uma imagem de até 12 MB.'); return storeImage(Buffer.from(await req.arrayBuffer())); },
  'GET clientes': ({ query }) => listCustomers(query.get('q') ?? '', Math.min(5000, Math.max(1, Math.trunc(Number(query.get('page') ?? 1)) || 1))),
  'GET clientes/:id': ({ id }) => customerDetail(id),
  'POST clientes/:id/vincular': async ({ req, id }) => { const b = await body(req, z.strictObject({ webId: z.uuid(), proof: z.enum(['telefone_conferido', 'conferencia_presencial']) })); await linkManual(id, b.webId, b.proof); },
};

const handle = ownerRoute(async ({ req, me, query }) => {
  const parts = req.nextUrl.pathname.replace(/^\/api\/admin\//, '').split('/').filter(Boolean).map(decodeURIComponent);
  const exact = routes[`${req.method} ${parts.join('/')}`];
  const fn = exact ?? routes[`${req.method} ${[parts[0], ':id', ...parts.slice(2)].join('/')}`];
  if (!fn) throw notFound('Endereço não encontrado.');
  return json((await fn({ req, me, query, id: exact ? '' : parts[1] ?? '' })) ?? { ok: true });
});
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };