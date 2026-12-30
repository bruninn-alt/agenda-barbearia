import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addDays } from '@/lib/time';
import { code, customer, freshDb, key, open, setClock, sql } from '../apoio';

beforeAll(() => freshDb('agenda'));
beforeEach(async () => { await sql('TRUNCATE outbox, booking_events, bookings, slots, days, idempotency_keys, consents, customers CASCADE'); await setClock('2027-01-05 07:00'); });
const D = '2027-01-06';
const load = async () => ({ ...(await import('@/domain/agenda')), ...(await import('@/domain/bookings')) });
const free = async (d: string) => (await (await load()).availability(d, 1)).days[0]!.slots.map((s) => s.hour);
const ownerId = 'dono';

describe('instalação nova', () => {
  it('traz Cabelo a R$ 45, perfil correto e nenhuma vaga', async () => {
    const { activeServices, allServices, publishedPage } = await import('@/domain/content'); const { availability } = await load();
    expect((await activeServices()).map((s) => [s.name, s.priceCents])).toEqual([['Cabelo', 4500]]);
    expect((await allServices()).filter((s) => s.example).every((s) => s.status === 'draft')).toBe(true);
    const p = await publishedPage();
    expect(p.professional.name).toBe('Marco');
    expect(p.address.street).toContain('441');
    const a = await availability(null, 14);
    expect(a.next).toBeNull();
    expect(a.freeDates).toEqual([]);
  });
});

describe('abrir horas', () => {
  it('08h e 09h surgem, 10h continua ausente e a versão sobe', async () => {
    const { availability } = await load(); const before = (await availability(D, 1)).version;
    await open(D, 8, 9);
    expect(await free(D)).toEqual([8, 9]);
    expect((await availability(D, 1)).version).toBeGreaterThan(before);
  });
  it('recusa hora passada, versão antiga, data além de 12 meses e simples fechamento de hora reservada', async () => {
    const { setSlot, createBooking } = await load();
    await setClock('2027-01-06 09:00');
    expect(await code(setSlot({ date: D, hour: 9, open: true, version: 0 }))).toBe('hora_passada');
    expect(await code(setSlot({ date: '2028-02-01', hour: 9, open: true, version: 0 }))).toBe('data_invalida');
    const [s] = await open(D, 14);
    expect(await code(setSlot({ date: D, hour: 14, open: false, version: s!.version - 1 }))).toBe('versao_desatualizada');
    const p = await customer(); await createBooking(p.account, s!.id, s!.version, key());
    expect(await code(setSlot({ date: D, hour: 14, open: false, version: s!.version + 1 }))).toBe('hora_reservada');
  });
  it('o banco recusa hora quebrada e duração diferente de 60 minutos', async () => {
    await sql('INSERT INTO days (local_date) VALUES ($1)', [D]);
    const bad = (start: string, mins: number) => code(sql(`INSERT INTO slots (local_date, local_hour, starts_at, ends_at) VALUES ($1, 9, $2::timestamptz, $2::timestamptz + make_interval(mins => $3))`, [D, start, mins]));
    expect(await bad(`${D}T09:30:00-03:00`, 60)).toBe('23514');
    expect(await bad(`${D}T09:00:00-03:00`, 30)).toBe('23514');
  });
});

describe('cancelar', () => {
  it('em dia aberto a hora futura volta; 09h continua livre o tempo todo', async () => {
    const { createBooking, cancelOwn } = await load(); const [a] = await open(D, 8, 9); const p = await customer();
    const b = await createBooking(p.account, a!.id, a!.version, key());
    expect(await free(D)).toEqual([9]);
    await cancelOwn(p.account, b.id, 1, key());
    expect(await free(D)).toEqual([8, 9]);
    expect((await sql<{ status: string }>('SELECT status FROM bookings'))[0]!.status).toBe('cancelled');
  });
  it('em dia fechado, com “manter fechado” ou depois do início, não volta', async () => {
    const { adminDay, adminSetStatus, cancelOwn, createBooking, setDayClosed } = await load(); const [a, b, c] = await open(D, 8, 9, 10);
    const p = await customer(), q = await customer(), r = await customer();
    const x = await createBooking(p.account, a!.id, a!.version, key()), y = await createBooking(q.account, b!.id, b!.version, key()), z = await createBooking(r.account, c!.id, c!.version, key());
    await adminSetStatus(y.id, 1, 'cancelar', { keepClosed: true });
    expect(await free(D)).toEqual([]);
    const closed = await setDayClosed({ date: D, closed: true, dayVersion: (await adminDay(D)).dayVersion });
    expect(closed.bookings.map((k) => k.hour)).toEqual([8, 10]);
    await cancelOwn(p.account, x.id, 1, key());
    expect(await free(D)).toEqual([]);
    await setClock('2027-01-06 10:10');
    await adminSetStatus(z.id, 1, 'cancelar');
    await setDayClosed({ date: D, closed: false, dayVersion: (await adminDay(D)).dayVersion });
    expect(await free(D)).toEqual([]);
  });
  it('concluir e falta só depois do início, e estados finais não reabrem', async () => {
    const { adminSetStatus, createBooking } = await load(); const [a] = await open(D, 8); const p = await customer(); const b = await createBooking(p.account, a!.id, a!.version, key());
    expect(await code(adminSetStatus(b.id, 1, 'concluir'))).toBe('ainda_nao_comecou');
    await setClock('2027-01-06 08:00'); await adminSetStatus(b.id, 1, 'concluir');
    expect(await code(adminSetStatus(b.id, 2, 'cancelar'))).toBe('reserva_encerrada');
    // Concluir cedo não devolve a hora.
    expect(await free(D)).toEqual([]);
  });
});

describe('prazo de 120 minutos', () => {
  it('exatamente 2h permite; 1h59 impede cancelar e remarcar', async () => {
    const { cancelOwn, createBooking, myBookings, rescheduleOwn } = await load(); const [a, b] = await open(D, 14, 16); const p = await customer(); const k = await createBooking(p.account, a!.id, a!.version, key());
    await setClock('2027-01-06 12:01');
    expect((await myBookings(p.account)).upcoming!.canChange).toBe(false);
    expect(await code(cancelOwn(p.account, k.id, 1, key()))).toBe('fora_do_prazo');
    expect(await code(rescheduleOwn(p.account, k.id, 1, b!.id, b!.version, key()))).toBe('fora_do_prazo');
    await setClock('2027-01-06 12:00');
    expect((await myBookings(p.account)).upcoming!.canChange).toBe(true);
    await rescheduleOwn(p.account, k.id, 1, b!.id, b!.version, key());
    expect(await free(D)).toEqual([14]);
  });
  it('destino ocupado ou fechado preserva a original com a mesma versão', async () => {
    const { createBooking, myBookings, rescheduleOwn } = await load(); const [a, b] = await open(D, 14, 16); const p = await customer(), q = await customer();
    const k = await createBooking(p.account, a!.id, a!.version, key()); await createBooking(q.account, b!.id, b!.version, key());
    expect(await code(rescheduleOwn(p.account, k.id, 1, b!.id, b!.version + 1, key()))).toBe('hora_ocupada');
    const m = (await myBookings(p.account)).upcoming!;
    expect([m.hour, m.version, m.status]).toEqual([14, 1, 'confirmed']);
  });
  it('titular não alcança reserva alheia', async () => {
    const { cancelOwn, createBooking, myBooking } = await load(); const [a] = await open(D, 14); const p = await customer(), q = await customer(); const k = await createBooking(p.account, a!.id, a!.version, key());
    expect(await code(myBooking(q.account, k.id))).toBe('nao_encontrado');
    expect(await code(cancelOwn(q.account, k.id, 1, key()))).toBe('nao_encontrado');
  });
  it('visita de ontem sem baixa não impede outra futura; trocar telefone não contorna o limite', async () => {
    const { createBooking } = await load(); const [a, b] = await open(D, 9, 15); const p = await customer(); await createBooking(p.account, a!.id, a!.version, key());
    await sql(`UPDATE customers SET phone = '+5511988887777' WHERE id = $1`, [p.id]);
    expect(await code(createBooking(p.account, b!.id, b!.version, key()))).toBe('ja_tem_reserva');
    await setClock('2027-01-06 10:30');
    expect(await code(createBooking(p.account, b!.id, b!.version, key()))).toBe('ok');
  });
});

describe('fechar dia e copiar', () => {
  it('fechamento manual sobrevive à reabertura, e a prévia lista o que volta', async () => {
    const { adminDay, reopenPreview, setDayClosed, setSlot } = await load(); const [, b] = await open(D, 9, 10, 11);
    await setSlot({ date: D, hour: 10, open: false, version: b!.version });
    await setDayClosed({ date: D, closed: true, dayVersion: (await adminDay(D)).dayVersion });
    const p = await reopenPreview(D);
    expect(p.reopen).toEqual([9, 11]);
    expect(p.keptClosed).toEqual([10]);
    await setDayClosed({ date: D, closed: false, dayVersion: p.dayVersion });
    expect(await free(D)).toEqual([9, 11]);
  });
  it('copia semana só nas lacunas, inclui hora que virou reserva, preserva destino e não leva clientes', async () => {
    const { adminDay, applyCopy, createBooking, previewCopy, setDayClosed, setSlot } = await load();
    const [a] = await open(D, 9, 10, 11); const p = await customer('Pessoa Copiada'); await createBooking(p.account, a!.id, a!.version, key());
    await open('2027-01-07', 9); await open('2027-01-08', 9);
    await setDayClosed({ date: '2027-01-08', closed: true, dayVersion: (await adminDay('2027-01-08')).dayVersion });
    const T = addDays(D, 7); const [t10] = await open(T, 10, 15); await setSlot({ date: T, hour: 10, open: false, version: t10!.version });
    await setDayClosed({ date: addDays('2027-01-07', 7), closed: true, dayVersion: 0 });
    const pv = await previewCopy('semana', D, T); const it = pv.items.find((i) => i.target === T)!;
    expect(it.open).toEqual([9, 11]);
    expect(it.keptClosed).toEqual([10]);
    expect(pv.items.find((i) => i.source === '2027-01-07')!.skipped).toBe('destino_fechado');
    expect(pv.items.find((i) => i.source === '2027-01-08')!.skipped).toBe('origem_fechada');
    // Algo muda no destino antes da gravação: a prévia antiga perde a validade e nada é escrito.
    await open(T, 18);
    expect(await code(applyCopy('semana', D, T, pv.fingerprint))).toBe('previa_antiga');
    expect(await free(T)).toEqual([15, 18]);
    await applyCopy('semana', D, T, (await previewCopy('semana', D, T)).fingerprint);
    expect(await free(T)).toEqual([9, 11, 15, 18]);
    expect((await adminDay(T)).slots.some((s) => s.booking)).toBe(false);
    expect(await sql('SELECT id FROM bookings')).toHaveLength(1);
  });
});

describe('balcão, serviço e previsão', () => {
  it('abrir e ocupar é ação explícita, nunca sobrepõe e registra a origem', async () => {
    const { adminAgenda, counterBooking } = await load(); const base = { date: D, hour: 13, name: 'Cliente Balcão', phone: '+5511977776666', origin: 'balcao' as const };
    expect(await code(counterBooking(ownerId, { ...base, openClosed: false }, key()))).toBe('hora_fechada');
    await counterBooking(ownerId, { ...base, openClosed: true }, key());
    expect(await code(counterBooking(ownerId, { ...base, phone: '+5511966665555', openClosed: true }, key()))).toBe('hora_ocupada');
    const [b] = await adminAgenda(D, D, false);
    expect([b!.origin, b!.name, b!.serviceName]).toEqual(['balcao', 'Cliente Balcão', null]);
    expect(await sql(`SELECT id FROM accounts WHERE name = 'Cliente Balcão'`)).toHaveLength(0);
  });
  it('dois indefinidos a R$ 45 e um de R$ 60 somam R$ 150; cancelando um, R$ 105; preço histórico fica', async () => {
    const { adminAgenda, adminSetStatus, assignService, counterBooking, daySummary } = await load(); const { saveService } = await import('@/domain/content');
    const made = [];
    for (const [i, hour] of [9, 10, 11].entries()) made.push(await counterBooking(ownerId, { date: D, hour, openClosed: true, name: `Pessoa ${i}`, phone: `+551197000000${i}`, origin: 'telefone' }, key()));
    const s = await saveService(null, 0, { name: 'Serviço teste', description: '', priceCents: 6000, category: 'Cabelo', tool: 'tesoura', status: 'active' });
    await assignService(made[2]!.id, 1, s.id);
    expect(await daySummary('2027-02-01')).toMatchObject({ confirmed: 0, forecastCents: 0, estimated: 0, withoutValue: 0 }); // dia vazio não prevê nada
    expect(await daySummary(D)).toMatchObject({ confirmed: 3, forecastCents: 15000, estimated: 2 });
    await saveService(s.id, s.version, { name: 'Outro nome', description: '', priceCents: 9900, category: 'Cabelo', tool: 'tesoura', status: 'inactive' });
    expect((await adminAgenda(D, D, false))[2]).toMatchObject({ serviceName: 'Serviço teste', servicePriceCents: 6000 });
    await adminSetStatus(made[0]!.id, 1, 'cancelar');
    expect(await daySummary(D)).toMatchObject({ confirmed: 2, forecastCents: 10500, estimated: 1 });
    await setClock('2027-01-06 12:00');
    await adminSetStatus(made[1]!.id, 1, 'falta'); await adminSetStatus(made[2]!.id, 2, 'concluir');
    expect(await daySummary(D)).toMatchObject({ confirmed: 0, completed: 1, forecastCents: 6000, estimated: 0 });
    const { setAverage } = await import('@/domain/content'); await setAverage(null);
    await counterBooking(ownerId, { date: D, hour: 17, openClosed: true, name: 'Sem valor', phone: '+5511970000009', origin: 'telefone' }, key());
    expect(await daySummary(D)).toMatchObject({ forecastCents: 6000, withoutValue: 1, estimated: 0 });
    await setAverage(4500);
  });
  it('vínculo de ficha manual é auditado, preserva histórico e busca ignora acentos', async () => {
    const { adminSetStatus, counterBooking, myBookings } = await load(); const { customerDetail, linkManual, listCustomers } = await import('@/domain/customers');
    const p = await customer('José Araújo', '+5511955554444');
    const b = await counterBooking(ownerId, { date: D, hour: 9, openClosed: true, name: 'Jose A.', phone: '+5511955554444', origin: 'balcao' }, key());
    await setClock('2027-01-06 09:30'); await adminSetStatus(b.id, 1, 'concluir');
    expect((await myBookings(p.account)).history).toHaveLength(0);
    expect((await listCustomers('ARAUJO', 1)).customers.map((c) => c.name)).toEqual(['José Araújo']);
    expect((await listCustomers('%', 1)).total).toBe(0);
    const d = await customerDetail(p.id);
    expect(d.samePhone).toHaveLength(1);
    await linkManual(d.samePhone[0]!.id, p.id, 'conferido no balcão');
    expect((await myBookings(p.account)).history).toHaveLength(1);
    expect(await sql(`SELECT 1 FROM audit_log WHERE action = 'vincular_ficha'`)).toHaveLength(1);
  });
});
