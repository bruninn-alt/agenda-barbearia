import Axe from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { AMANHA, expect, HOJE, h, hora, RESERVADO, test, vaga } from './apoio';

test('14 Mobile', async ({ casa }) => {
  const d = await casa.dono(); await casa.abrir(d.ctx, AMANHA, 9, 10, 11); const cel = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }; const a = await casa.cliente('Ana Fictícia', cel), p = a.page;
  // A cena fica presa na rede: a reserva não espera por ela.
  await p.route('**/cena/mobile/**', () => undefined); await p.goto('/', { waitUntil: 'domcontentloaded' }); await expect(p.locator('h1')).toBeVisible(); await p.getByRole('link', { name: 'Reservar horário' }).first().tap(); await p.waitForURL('**/reservar', { waitUntil: 'commit' }); await expect(hora(p, 9)).toBeVisible(); casa.nota('cena bloqueada na rede', 'título, ação e agenda funcionam');
  await p.goBack({ waitUntil: 'commit' }); await expect(p.locator('h1')).toBeVisible(); await p.goForward({ waitUntil: 'commit' }); await expect(hora(p, 10)).toBeVisible(); await hora(p, 10).tap(); await expect(p.locator('.reserva-painel')).toContainText('10h às 11h');
  // Sem rede ao confirmar, volta e verifica: uma única reserva.
  await a.ctx.setOffline(true); await expect(p.locator('.cal-status')).toContainText('Sem conexão'); await p.getByRole('button', { name: 'Confirmar horário' }).tap(); await expect(p.getByRole('button', { name: 'Verificar minha reserva' })).toBeVisible(); await expect(p.locator('.reserva-painel')).toContainText('10h às 11h'); await a.ctx.setOffline(false); await expect(p.locator('.cal-status')).toBeEmpty({ timeout: 15000 }); await p.getByRole('button', { name: 'Verificar minha reserva' }).tap(); await expect(p.locator('h1')).toHaveText(RESERVADO); expect(await casa.conta('bookings')).toBe(1); casa.nota('queda e retorno da rede', 'uma reserva, hora preservada na tela');
  // Teclado do começo ao fim.
  const b = await casa.cliente('Bento Fictício', cel); await b.page.goto('/reservar'); await hora(b.page, 9).focus(); await b.page.keyboard.press('Enter'); await expect(b.page.locator('.reserva-painel')).toBeFocused(); let foco = ''; for (let i = 0; i < 12 && foco !== 'Confirmar horário'; i++) { await b.page.keyboard.press('Tab'); foco = await b.page.evaluate(() => document.activeElement?.textContent ?? ''); } expect(foco).toBe('Confirmar horário'); await b.page.keyboard.press('Enter'); await expect(b.page.locator('h1')).toHaveText(RESERVADO); await expect(b.page.locator('h1')).toBeFocused(); casa.nota('só teclado', 'reservou sem toque');
  // Movimento reduzido: mesma página, sem trecho longo e sem quadros.
  const r = await casa.visitante({ ...cel, reducedMotion: 'reduce' }); const quadros: string[] = []; r.on('request', (q) => { if (/cena\/mobile\/\d+/.test(q.url())) quadros.push(q.url()); }); await r.goto('/'); await r.waitForTimeout(1500); expect(await r.evaluate(() => document.documentElement.dataset.movimento)).toBe('estatico'); expect(quadros.length).toBeLessThanOrEqual(1); expect(await r.locator('.entrada').evaluate((e) => (e as HTMLElement).offsetHeight / innerHeight)).toBeLessThan(1.05); await expect(r.locator('.cardapio, .unico')).toBeVisible(); casa.nota('movimento reduzido', `${quadros.length} imagem da cena, entrada com uma tela`);
});

const rolagem = (p: Page) => p.evaluate(() => { const w = document.documentElement.clientWidth; return document.documentElement.scrollWidth - w; });
/** Alvos de toque com menos de 44 px. Links dentro de frase ficam de fora, como prevê a WCAG 2.5.8. */
const pequenos = (p: Page) => p.evaluate(() => [...document.querySelectorAll<HTMLElement>('a[href], button, summary, select, input:not([type=file])')].filter((e) => { if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; if (e.closest('.so-leitor, .pular')) return false; const alvo = e.closest('label') ?? e; const r = alvo.getBoundingClientRect(); if (r.height >= 43.5 && r.width >= 43.5) return false; return !(e.tagName === 'A' && e.closest('p, dd, li, small, address') && !e.matches('.bt, .bt-texto')); }).map((e) => `${e.tagName} ${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));

test('15 Larguras, toque e zoom de 200%', async ({ casa }) => {
  const d = await casa.dono(); const s = await casa.abrir(d.ctx, AMANHA, 9, 10, 11, 14); const a = await casa.cliente('Ana Fictícia'); await casa.reservar(a.ctx, s[0]!); const v = await casa.visitante(); const ruins: string[] = [];
  const telas: [Page, string[]][] = [[v, ['/', '/reservar', '/entrar', '/criar-conta', '/privacidade']], [a.page, ['/minha-conta']], [d.page, ['/admin', '/admin/horarios', '/admin/servicos', '/admin/pagina', '/admin/clientes']]];
  // 683 × 384 é a área útil de 1366 × 768 com zoom de 200%.
  await Promise.all(telas.map(async ([p, urls]) => { for (const u of urls) { await p.setViewportSize({ width: 390, height: 844 }); await p.goto(u); await p.waitForTimeout(500); for (const [w, hh] of [[360, 780], [390, 844], [430, 932], [768, 1024], [1366, 768], [1920, 1080], [683, 384]] as const) { await p.setViewportSize({ width: w, height: hh }); await p.waitForTimeout(80); const x = await rolagem(p); if (x > 0) ruins.push(`${u} ${w}px: rolagem lateral ${x}px`); if (w === 390) for (const t of await pequenos(p)) ruins.push(`${u}: alvo pequeno ${t}`); } } }));
  expect(ruins).toEqual([]); casa.nota('telas', '11 páginas em 360, 390, 430, 768, 1366, 1920 e 200% de zoom, sem rolagem lateral; alvos de 44 px em 390');
});

test('16 Contraste e semântica (axe)', async ({ casa }) => {
  const d = await casa.dono(); const s = await casa.abrir(d.ctx, AMANHA, 9, 10, 11); const a = await casa.cliente('Ana Fictícia'); await casa.reservar(a.ctx, s[0]!); const e = await casa.visitante({ reducedMotion: 'reduce' }), m = await casa.visitante(); const falhas: string[] = []; let n = 0;
  const ver = async (p: Page, nome: string) => { const r = await new Axe({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('iframe').exclude(nome === 'cena 0' || nome === 'cena 0.55' ? '.servicos' : 'iframe').analyze(); // antes do papel, a lista está recortada por máscara, sem pixel na tela
    n++; for (const x of r.violations) for (const y of x.nodes.slice(0, 4)) falhas.push(`${nome}: ${x.id} ${y.target.join(' ')} ${y.any[0]?.message.slice(0, 130) ?? ''}`); };
  await Promise.all([
    (async () => { for (const u of ['/', '/reservar', '/entrar', '/criar-conta', '/recuperar-senha', '/privacidade']) { await e.goto(u); await e.waitForTimeout(500); await ver(e, u); } })(),
    (async () => { await m.goto('/'); for (const p of [0, 0.55, 1]) { await m.evaluate((x) => { const t = document.querySelector<HTMLElement>('.entrada')!; scrollTo(0, x * (t.offsetHeight - innerHeight)); }, p); await m.waitForTimeout(900); await ver(m, `cena ${p}`); } })(),
    (async () => { await a.page.goto('/minha-conta'); await ver(a.page, '/minha-conta'); for (const u of ['/admin', '/admin/horarios', '/admin/servicos', '/admin/pagina', '/admin/clientes']) { await d.page.goto(u); await d.page.waitForTimeout(700); await ver(d.page, u); } })(),
  ]);
  expect(falhas).toEqual([]); casa.nota('axe', `${n} estados, WCAG 2.2 A e AA, nenhuma violação`);
});

test('17 Canal ao vivo cai e volta', async ({ casa }) => {
  const d = await casa.dono(), v = await casa.visitante(); await v.route('**/api/events', (r) => r.abort()); await v.goto('/reservar'); await expect(v.locator('.cal-status')).toContainText('Atualizando horários'); const t0 = Date.now(); await casa.abrir(d.ctx, HOJE, 12); await expect(hora(v, 12)).toBeVisible({ timeout: 14000 }); const poll = Date.now() - t0;
  await v.unroute('**/api/events'); await expect(v.locator('.cal-status')).toBeEmpty({ timeout: 32000 }); await d.page.goto('/admin/horarios'); const t1 = Date.now(); await vaga(d.page, 13).click(); await expect(hora(v, 13)).toBeVisible(); casa.nota('contingência', `sem canal, consulta periódica mostrou a vaga em ${(poll / 1000).toFixed(1)} s; reconectado, ${Date.now() - t1} ms`); expect(poll).toBeLessThan(12000); void h;
});

test('18 Movimento, cursor e cortina', async ({ casa }) => {
  const erros: string[] = []; const v = await casa.visitante({ viewport: { width: 1366, height: 768 } }); v.on('pageerror', (e) => erros.push(e.message)); await v.goto('/'); const tem = () => v.evaluate(() => document.querySelector('.bolinha')?.hasAttribute('data-visivel') ?? false);
  // A bolinha acompanha o mouse, o cursor do sistema continua visível e o clique chega ao link.
  await v.mouse.move(300, 300); await expect.poll(async () => { await v.mouse.move(320 + Math.random() * 40, 320); return tem(); }).toBe(true); const q = (await v.locator('.letreiro .bt').boundingBox())!; const alvo = await v.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('a')?.getAttribute('href'), [q.x + q.width / 2, q.y + q.height / 2]); expect(alvo).toBe('/reservar'); expect(await v.evaluate(() => [...document.querySelectorAll('body, body *')].filter((e) => getComputedStyle(e).cursor === 'none').length)).toBe(0);
  // 441: começa coberto, termina limpo.
  const irAo441 = async (topo: number) => { await v.evaluate((t) => { const e = document.querySelector('.numero')!; scrollTo({ top: e.getBoundingClientRect().top + scrollY - innerHeight * t, behavior: 'instant' }); }, topo); }; const passo = () => v.evaluate(() => Number(getComputedStyle(document.querySelector('.numero')!).getPropertyValue('--s'))); expect(await passo()).toBe(0); await irAo441(0.8); await expect.poll(passo).toBeGreaterThan(0); expect(await passo()).toBeLessThan(0.32); await irAo441(0); await expect.poll(passo).toBeGreaterThan(0.62);
  for (const w of [1366, 390]) { await v.setViewportSize({ width: w, height: 800 }); for (const y of [0.3, 0.5, 0.7, 0.85, 1]) { await v.evaluate((f) => scrollTo({ top: f * document.documentElement.scrollHeight, behavior: 'instant' }), y); await v.waitForTimeout(80); expect(await rolagem(v)).toBeLessThanOrEqual(0); } }
  await v.setViewportSize({ width: 1366, height: 768 }); await v.locator('.rodape-acao .bt').click(); await v.waitForURL('**/reservar', { waitUntil: 'commit' }); await expect(v.locator('h1')).toBeVisible(); await expect(v.locator('.cortina')).toBeHidden(); expect(await tem()).toBe(false); expect(erros).toEqual([]);
  // Movimento reduzido: ponteiro comum, número limpo, nada escondido e sem cortina.
  const r = await casa.visitante({ reducedMotion: 'reduce' }); await r.goto('/'); await r.mouse.move(200, 200); await r.mouse.move(400, 300); expect(await r.evaluate(() => [!document.querySelector('.bolinha')!.hasAttribute('data-visivel'), getComputedStyle(document.body).cursor, getComputedStyle(document.querySelector('.numero-navalha')!).display, [...document.querySelectorAll('main *')].filter((e) => getComputedStyle(e).animationTimeline.includes('view')).length])).toEqual([true, 'auto', 'none', 0]);
  casa.nota('cursor', 'normal do sistema, com bolinha que não intercepta o clique; ela some no movimento reduzido'); casa.nota('441 e cortina', 'coberto ao entrar, limpo ao sair; cortina termina escondida'); casa.nota('rolagem lateral', 'nenhuma em 1366 e 390, ao longo da página');
});
