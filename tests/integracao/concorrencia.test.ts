import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { code, customer, freshDb, key, open, setClock, sql } from '../apoio';

beforeAll(() => freshDb('concorrencia'));
beforeEach(async () => { await sql('TRUNCATE outbox, booking_events, bookings, slots, days, idempotency_keys, consents CASCADE'); await setClock('2027-01-05 07:00'); });
const D = '2027-01-06';

describe('acessos simultâneos', () => {
  it('doze clientes na mesma hora: um sucesso, onze conflitos, uma linha confirmada', async () => {
    const { createBooking } = await import('@/domain/bookings');
    const [s] = await open(D, 8);
    const people = await Promise.all(Array.from({ length: 12 }, () => customer()));
    const r = await Promise.all(people.map((p) => code(createBooking(p.account, s!.id, s!.version, key()))));
    expect(r.filter((x) => x === 'ok')).toHaveLength(1);
    expect(r.filter((x) => x !== 'ok')).toEqual(Array(11).fill('hora_ocupada'));
    expect(await sql(`SELECT id FROM bookings WHERE status = 'confirmed'`)).toHaveLength(1);
  });
  it('mesmo titular em duas abas só consegue uma reserva futura', async () => {
    const { createBooking } = await import('@/domain/bookings');
    const [a, b] = await open(D, 9, 10); const p = await customer();
    const r = await Promise.all([a!, b!].map((s) => code(createBooking(p.account, s.id, s.version, key()))));
    expect(r.sort()).toEqual(['ja_tem_reserva', 'ok']);
  });
  it('balcão e web disputando com o mesmo telefone: só uma reserva', async () => {
    const { createBooking, counterBooking } = await import('@/domain/bookings');
    const [a] = await open(D, 9, 10); const p = await customer();
    const r = await Promise.all([code(createBooking(p.account, a!.id, a!.version, key())), code(counterBooking('dono', { date: D, hour: 10, openClosed: false, name: 'Mesmo Telefone', phone: p.phone, origin: 'balcao' }, key()))]);
    expect(r.filter((x) => x === 'ok')).toHaveLength(1);
    expect(await sql(`SELECT id FROM bookings`)).toHaveLength(1);
  });
  it('telefone de ficha manual com visita bloqueia a web sem revelar a visita', async () => {
    const { createBooking, counterBooking } = await import('@/domain/bookings');
    const [a] = await open(D, 9, 10); const p = await customer();
    await counterBooking('dono', { date: D, hour: 10, openClosed: false, name: 'Outra Pessoa', phone: p.phone, origin: 'telefone' }, key());
    const e = await createBooking(p.account, a!.id, a!.version, key()).catch((x: unknown) => x) as Error & { code: string };
    expect(e.code).toBe('fale_com_a_barbearia');
    expect(e.message).not.toMatch(/telefone|Outra|10h|reserva/i);
  });
  it('clique duplo com a mesma chave devolve a mesma reserva e uma tarefa por janela', async () => {
    const { createBooking } = await import('@/domain/bookings'); const { setMyReminders } = await import('@/domain/reminders');
    const [s] = await open('2027-01-08', 14); const p = await customer(); await setMyReminders(p.account, true, 'conta'); const k = key();
    const r = await Promise.all([1, 2, 3, 4].map(() => createBooking(p.account, s!.id, s!.version, k)));
    expect(new Set(r.map((x) => x.id)).size).toBe(1);
    expect(await sql('SELECT id FROM bookings')).toHaveLength(1);
    expect(await sql('SELECT id FROM outbox')).toHaveLength(2);
    // Resposta perdida: repetir depois recupera o resultado. Corpo diferente é conflito.
    expect((await createBooking(p.account, s!.id, s!.version, k)).replayed).toBe(true);
    expect(await code(createBooking(p.account, s!.id, s!.version + 9, k))).toBe('chave_reutilizada');
  });
  it('fechar o dia e reservar ao mesmo tempo nunca deixa vaga livre em dia fechado', async () => {
    const { createBooking } = await import('@/domain/bookings'); const { adminDay, availability, setDayClosed } = await import('@/domain/agenda');
    for (let i = 0; i < 6; i++) {
      const date = `2027-01-${10 + i}`; const [s] = await open(date, 9, 10); const p = await customer(); const v = (await adminDay(date)).dayVersion;
      const [b, c] = await Promise.all([code(createBooking(p.account, s!.id, s!.version, key())), code(setDayClosed({ date, closed: true, dayVersion: v }))]);
      expect(c).toBe('ok');
      expect(['ok', 'hora_fechada']).toContain(b);
      expect((await availability(date, 1)).days[0]!.slots).toHaveLength(0);
    }
  });
  it('dois clientes remarcando para o mesmo destino: um troca, o outro mantém o original', async () => {
    const { createBooking, rescheduleOwn } = await import('@/domain/bookings');
    const [a, b, c] = await open(D, 9, 10, 15); const p = await customer(), q = await customer();
    const x = await createBooking(p.account, a!.id, a!.version, key()), y = await createBooking(q.account, b!.id, b!.version, key());
    const r = await Promise.all([code(rescheduleOwn(p.account, x.id, 1, c!.id, c!.version, key())), code(rescheduleOwn(q.account, y.id, 1, c!.id, c!.version, key()))]);
    expect(r.sort()).toEqual(['hora_ocupada', 'ok']);
    const hours = (await sql<{ h: number }>(`SELECT s.local_hour AS h FROM bookings b JOIN slots s ON s.id = b.slot_id WHERE b.status = 'confirmed' ORDER BY 1`)).map((v) => v.h);
    expect(hours).toHaveLength(2);
    expect(hours).toContain(15);
    expect([9, 10]).toContain(hours[0]);
  });
});
