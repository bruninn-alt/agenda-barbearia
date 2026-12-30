import { randomUUID } from 'node:crypto';
import dns from 'node:dns';
import { hash } from '@node-rs/argon2';
import { expect, test as base, type APIResponse, type BrowserContext, type BrowserContextOptions, type Page } from '@playwright/test';
import pg from 'pg';
import { seedBase } from '../../scripts/lib';
import { totp } from './totp.mjs';

export { expect };
export const LANES = 3;
export const PG = 'postgresql://agenda:agenda_local@127.0.0.1:55433/';
export const porta = (lane: number) => 3101 + lane;
/** O painel mora em outro endereço, como na publicação. */
export const painel = (lane: number) => `http://painel.localhost:${porta(lane)}`;
// O navegador resolve *.localhost sozinho; o Node no Windows, não.
type Busca = (h: string, ...a: unknown[]) => unknown;
for (const alvo of [dns, dns.promises] as unknown as { lookup: Busca }[]) { const busca = alvo.lookup; alvo.lookup = (h, ...a) => busca(h.endsWith('.localhost') ? 'localhost' : h, ...a); }
export const banco = (lane: number) => `agenda_e2e_${lane}`;

/** Credenciais de teste. Só existem nos bancos agenda_e2e_*. */
export const SENHA = 'frase longa de teste local';
export const DONO = { usuario: 'marco-teste', senha: 'cadeira de couro em teste' };
/** Terça-feira. O relógio do banco fica parado aqui até o teste mudar. */
export const HOJE = '2027-03-09';
export const AMANHA = '2027-03-10';

export type Cliente = { ctx: BrowserContext; page: Page; nome: string; usuario: string; telefone: string };
type Slot = { id: string; date: string; hour: number; version: number };

export class Casa {
  private ctxs: BrowserContext[] = [];
  private n = 0;
  constructor(readonly url: string, readonly painel: string, readonly dbUrl: string, private readonly pool: pg.Pool, private readonly novo: (o?: BrowserContextOptions) => Promise<BrowserContext>, readonly nota: (k: string, v: string) => void) {}

  sql = async <T extends pg.QueryResultRow>(q: string, v: unknown[] = []) => (await this.pool.query<T>(q, v)).rows;
  conta = async (q: string, v: unknown[] = []) => Number((await this.sql<{ n: string }>(`SELECT count(*) AS n FROM ${q}`, v))[0]!.n);
  relogio = (local: string | null) => this.sql(`UPDATE test_clock SET fixed = $1::timestamp AT TIME ZONE 'America/Sao_Paulo'`, [local]);

  /** Instalação nova, com a conta do barbeiro já criada. */
  async limpar() {
    await this.sql(`TRUNCATE accounts, customers, days, slots, services, bookings, booking_events, audit_log, settings, page_revisions, media, idempotency_keys, consents, outbox, notification_events, rate_limits, local_messages, verification_tokens CASCADE`);
    await seedBase(this.dbUrl);
    await this.sql(`UPDATE agenda_lock SET version = version + 1`).catch(() => undefined);
    await this.relogio(`${HOJE} 07:00`);
    const id = randomUUID();
    await this.sql(`INSERT INTO accounts (id, name, email, username, "displayUsername", role) VALUES ($1, 'Marco', 'dono@teste.invalid', $2, $2, 'owner')`, [id, DONO.usuario]);
    await this.sql(`INSERT INTO credentials (id, "accountId", "providerId", "userId", password) VALUES ($1, $2, 'credential', $2, $3)`, [randomUUID(), id, await hash(DONO.senha, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 })]);
  }
  async contexto(o?: BrowserContextOptions) {
    const c = await this.novo({ baseURL: this.url, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', ...o });
    this.ctxs.push(c);
    return c;
  }
  async visitante(o?: BrowserContextOptions) { return (await this.contexto(o)).newPage(); }
  private base = (caminho: string) => (caminho.startsWith('/api/admin') ? this.painel : this.url);
  /** Chamada como o navegador faria, com a origem do site ou do painel. */
  envia = (c: BrowserContext, metodo: 'POST' | 'PUT' | 'PATCH' | 'DELETE', caminho: string, data?: unknown, chave?: string): Promise<APIResponse> =>
    c.request.fetch(this.base(caminho) + caminho, { method: metodo, data: data as object, headers: { origin: this.base(caminho), ...(chave ? { 'idempotency-key': chave } : {}) } });

  async cliente(nome: string, o?: BrowserContextOptions, telefone?: string): Promise<Cliente> {
    const i = ++this.n;
    const ctx = await this.contexto(o);
    const usuario = `${nome.split(' ')[0]!.toLowerCase()}.${i}`;
    const tel = telefone ?? `(11) 99000-${String(1000 + i)}`;
    const r = await this.envia(ctx, 'POST', '/api/auth/sign-up', { nome, usuario, telefone: tel, email: `${usuario}@teste.invalid`, senha: SENHA, confirmar: SENHA, manter: false });
    expect(r.ok(), await r.text()).toBe(true);
    return { ctx, page: await ctx.newPage(), nome, usuario, telefone: tel };
  }
  /** Entra pelo mesmo caminho do painel: senha, ativação do segundo fator e código. */
  async dono(o?: BrowserContextOptions) {
    const ctx = await this.contexto({ baseURL: this.painel, ...o });
    expect((await this.envia(ctx, 'POST', '/api/admin/auth/login', DONO)).ok()).toBe(true);
    const e = (await (await this.envia(ctx, 'POST', '/api/admin/auth/enroll', { senha: DONO.senha })).json()) as { secret: string };
    expect((await this.envia(ctx, 'POST', '/api/admin/auth/code', { code: totp(e.secret), backup: false })).ok()).toBe(true);
    return { ctx, page: await ctx.newPage(), segredo: e.secret };
  }
  /** Abre horas pela API do painel. */
  async abrir(dono: BrowserContext, date: string, ...horas: number[]): Promise<Slot[]> {
    for (const hour of horas) {
      const d = (await (await dono.request.get(`${this.painel}/api/admin/horarios?date=${date}`)).json()) as { day: { slots: { hour: number; version: number }[] } };
      const r = await this.envia(dono, 'POST', '/api/admin/horarios/vaga', { date, hour, open: true, version: d.day.slots[hour]!.version });
      expect(r.ok(), await r.text()).toBe(true);
    }
    return this.vagas(date, horas);
  }
  vagas = (date: string, horas: number[]) => this.sql<Slot>('SELECT id, local_date AS date, local_hour AS hour, version::int FROM slots WHERE local_date = $1 AND local_hour = ANY($2::int[]) ORDER BY local_hour', [date, horas]);
  /** Reserva pela API. Com exato = false devolve a resposta sem exigir sucesso. */
  reservar = async (c: BrowserContext, s: Slot, chave = randomUUID(), exato = true) => { const r = await this.envia(c, 'POST', '/api/bookings', { slotId: s.id, version: s.version }, chave); if (exato) expect(r.status(), await r.text()).toBe(201); return r; };
  livres = async (date: string) => ((await (await fetch(`${this.url}/api/availability?from=${date}&days=1`)).json()) as { days: { slots: { hour: number }[] }[] }).days[0]!.slots.map((s) => s.hour);
  async fechar() { await Promise.all(this.ctxs.map((c) => c.close().catch(() => undefined))); }
}

export const test = base.extend<{ casa: Casa }>({
  casa: async ({ browser }, use, info) => {
    const lane = info.parallelIndex;
    const pool = new pg.Pool({ connectionString: PG + banco(lane), max: 4 });
    const casa = new Casa(`http://localhost:${porta(lane)}`, painel(lane), PG + banco(lane), pool, (o) => browser.newContext(o), (type, description) => info.annotations.push({ type, description }));
    await casa.limpar();
    await use(casa);
    await casa.fechar();
    await pool.end();
  },
});

export const h = (n: number) => `${String(n).padStart(2, '0')}h`;
/** Botão ou link de uma hora livre na agenda pública. */
export const hora = (p: Page, n: number) => p.locator('.cal-horas .hora', { hasText: h(n) });
/** Quadradinho da hora na tela Horários do painel. */
export const vaga = (p: Page, n: number) => p.locator('.grade-horas .vaga', { hasText: h(n) });
export const RESERVADO = /Seu horário com o Marco está confirmado/;

/** Executa a ação e mede até cada condição ficar verdadeira na tela. */
export async function propagacao(acao: () => Promise<unknown>, ...condicoes: (() => Promise<unknown>)[]) {
  const t = Date.now();
  const medidas = condicoes.map((c) => c().then(() => Date.now() - t));
  await acao();
  return Promise.all(medidas);
}
