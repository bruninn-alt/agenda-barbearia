import { randomUUID } from 'node:crypto';
import { AMANHA, expect, HOJE, hora, propagacao, RESERVADO, SENHA, test, vaga } from './apoio';

test('01 Instalação nova', async ({ casa }) => {
  const p = await casa.visitante();
  await p.goto('/');
  await expect(p.locator('#servicos')).toContainText('Cabelo'); await expect(p.locator('#servicos')).toContainText('45,00'); await expect(p.locator('#servicos')).not.toContainText('Barba');
  await expect(p.locator('h1')).toHaveText('Casa Modelo Barbearia'); await expect(p.locator('#local')).toContainText('Rua Exemplo, 441 – Bairro Modelo, São Paulo – SP, 00000-000'); await expect(p.locator('#local')).toContainText('(11) 90000-0000');
  await expect(p.locator('.hora')).toHaveCount(0); await expect(p.locator('#agenda')).toContainText('Não há horários disponíveis nesta data');
  await p.goto('/reservar'); await expect(p.locator('.hora')).toHaveCount(0);
  const a = (await (await p.request.get('/api/availability?days=14')).json()) as { days: { slots: unknown[] }[]; next: unknown };
  expect(a.days.flatMap((d) => d.slots)).toHaveLength(0); expect(a.next).toBeNull(); expect(await casa.conta('free_slots')).toBe(0);
  casa.nota('banco', 'nenhuma vaga livre, um serviço ativo (R$ 45,00)');
});

test('02 Marco abre 08h e 09h', async ({ casa }) => {
  const d = await casa.dono(), a = await casa.visitante(), b = await casa.visitante();
  await Promise.all([a.goto('/'), b.goto('/reservar'), d.page.goto('/admin/horarios')]);
  await expect(vaga(d.page, 8)).toBeEnabled(); await a.waitForTimeout(600); const tempos: number[] = [];
  for (const n of [8, 9]) tempos.push(...await propagacao(() => vaga(d.page, n).click(), () => expect(hora(a, n)).toBeVisible(), () => expect(hora(b, n)).toBeVisible()));
  await expect(hora(a, 10)).toHaveCount(0); await expect(hora(b, 10)).toHaveCount(0); await expect(vaga(d.page, 8)).toContainText('Livre');
  expect(await casa.livres(HOJE)).toEqual([8, 9]); expect(Math.max(...tempos)).toBeLessThan(2000);
  casa.nota('propagação', `${tempos.join(' / ')} ms (página inicial e reserva, 08h e 09h)`);
  const t = await propagacao(() => vaga(d.page, 9).click(), () => expect(hora(a, 9)).toHaveCount(0), () => expect(hora(b, 9)).toHaveCount(0));
  expect(Math.max(...t)).toBeLessThan(2000); casa.nota('retirar 09h', `${t.join(' / ')} ms`);
});

test('03 Reserva às 08h pela tela, do cadastro ao comprovante', async ({ casa }) => {
  const d = await casa.dono(); await casa.abrir(d.ctx, HOJE, 8, 9);
  // 08h está a menos de 2 h do relógio parado às 07h: a revisão precisa avisar antes de confirmar.
  const a = await casa.visitante(); const b = await casa.cliente('Bento Fictício'); await Promise.all([b.page.goto('/reservar'), d.page.goto('/admin'), a.goto('/')]);
  await hora(a, 8).click(); await a.waitForURL(/\/reservar\?hora=/); const painel = a.locator('.reserva-painel'); await expect(painel).toContainText('08h às 09h'); await expect(painel).toContainText('1 hora com Marco');
  await painel.getByLabel('Seu nome').fill('Ana Fictícia'); await painel.getByLabel('Celular com DDD').fill('11 99111-2233'); await painel.getByLabel('E-mail de recuperação').fill('ana@teste.invalid'); await painel.getByLabel('Usuário').fill('Ana.Ficticia');
  await painel.getByLabel('Senha', { exact: true }).fill(SENHA); await painel.getByLabel('Repita a senha').fill(SENHA); await painel.getByRole('button', { name: 'Criar conta' }).last().click();
  await expect(painel).toContainText('Ana Fictícia'); await expect(painel).toContainText('08h às 09h'); await expect(painel).toContainText('Você escolhe o serviço na barbearia. Pagamento no local.'); await expect(painel).toContainText('Faltam menos de 2 horas'); await expect(painel).not.toContainText('45,00');
  const t = await propagacao(() => a.getByRole('button', { name: 'Confirmar horário' }).click(), () => expect(a.locator('h1')).toHaveText(RESERVADO), () => expect(hora(b.page, 8)).toHaveCount(0), () => expect(d.page.locator('.compromisso')).toContainText('Ana Fictícia'));
  await expect(hora(b.page, 9)).toBeVisible(); const linha = d.page.locator('.compromisso'); await expect(linha).toContainText('(11) 99111-2233'); await expect(linha).toContainText('A definir'); await expect(linha).toContainText('08h às 09h');
  const r = (await casa.sql<{ id: string; status: string; service_id: string | null }>('SELECT id, status, service_id FROM bookings'))[0]!; expect(r).toMatchObject({ status: 'confirmed', service_id: null }); expect(await casa.conta('bookings')).toBe(1);
  const ics = async () => (await (await a.request.get(`/api/me/bookings/${r.id}/ics`)).text()); const um = await ics(); expect(um).toContain('DTSTART:20270309T110000Z'); expect(/UID:(.+)/.exec(um)![1]).toBe(/UID:(.+)/.exec(await ics())![1]);
  expect(Math.max(...t)).toBeLessThan(2500); casa.nota('confirmar → comprovante / outro cliente / painel', `${t.join(' / ')} ms`);
  await a.goto('/reservar'); await expect(a.locator('h1')).toHaveText('Você já tem um horário marcado');
});

test('04 Concorrência na mesma hora', async ({ casa }) => {
  const d = await casa.dono(); await casa.abrir(d.ctx, AMANHA, 8, 9, 10, 11); const [a, b] = await Promise.all([casa.cliente('Ana Fictícia'), casa.cliente('Bento Fictício')]);
  await Promise.all([a, b].map(async (c) => { await c.page.goto('/reservar'); await hora(c.page, 8).click(); await expect(c.page.getByRole('button', { name: 'Confirmar horário' })).toBeEnabled(); }));
  // O aviso ao vivo pode desativar o botão de quem perdeu antes do clique. O desfecho é conferido logo abaixo.
  await Promise.all([a, b].map((c) => c.page.getByRole('button', { name: 'Confirmar horário' }).click({ timeout: 3000 }).catch(() => undefined)));
  const fim = await Promise.all([a, b].map((c) => Promise.race([c.page.getByRole('heading', { name: RESERVADO }).waitFor().then(() => 'reservou'), c.page.getByText('Esse horário acabou de sair.').waitFor().then(() => 'perdeu')])));
  expect(fim.sort()).toEqual(['perdeu', 'reservou']); expect(await casa.conta(`bookings WHERE status = 'confirmed'`)).toBe(1);
  const perdeu = (await a.page.getByText('Esse horário acabou de sair.').count()) ? a : b; await expect(perdeu.page.locator('.perdeu .hora')).toHaveCount(3); await expect(perdeu.page.locator('.painel-hora')).toContainText('08h às 09h');
  // Escolher uma das alternativas funciona sem recarregar nem perder a sessão.
  await perdeu.page.locator('.perdeu .hora').first().click(); await perdeu.page.getByRole('button', { name: 'Confirmar horário' }).click(); await expect(perdeu.page.locator('h1')).toHaveText(RESERVADO);
  casa.nota('resultado', 'um sucesso, um conflito com 3 alternativas livres, uma linha confirmada na vaga');
});

test('05 Concorrência em horas diferentes', async ({ casa }) => {
  const d = await casa.dono(); await casa.abrir(d.ctx, AMANHA, 8, 9, 10); const a = await casa.cliente('Ana Fictícia'); const outra = await a.ctx.newPage();
  for (const [p, n] of [[a.page, 8], [outra, 9]] as const) { await p.goto('/reservar'); await hora(p, n).click(); await expect(p.getByRole('button', { name: 'Confirmar horário' })).toBeEnabled(); }
  await Promise.all([a.page, outra].map((p) => p.getByRole('button', { name: 'Confirmar horário' }).click())); await expect.poll(() => casa.conta('bookings')).toBe(1); await a.page.waitForTimeout(700); expect(await casa.conta('bookings')).toBe(1);
  // Balcão primeiro, site depois, com o mesmo telefone.
  await d.page.goto('/admin'); await d.page.getByRole('button', { name: 'Novo horário' }).click(); const f = d.page.locator('dialog[open]'); await f.getByLabel('Dia').fill(AMANHA); await f.getByLabel('Hora').selectOption({ label: '10h às 11h' }); await f.getByLabel('Celular ou telefone').fill('(11) 99222-3344'); await f.getByLabel('Nome').fill('Caio Fictício'); await f.getByLabel('Origem').selectOption('balcao'); await f.getByRole('button', { name: 'Marcar horário' }).click(); await expect(d.page.getByText('Caio Fictício marcado para')).toBeVisible();
  await casa.abrir(d.ctx, AMANHA, 11); const c = await casa.cliente('Caio Outro', undefined, '(11) 99222-3344'); await c.page.goto('/reservar'); await hora(c.page, 11).click(); await c.page.getByRole('button', { name: 'Confirmar horário' }).click();
  await expect(c.page.locator('.reserva-painel .aviso-erro')).toBeVisible(); const texto = await c.page.locator('.reserva-painel .aviso-erro').innerText(); expect(texto).not.toMatch(/10h|Caio/); expect(await casa.conta('bookings')).toBe(2);
  casa.nota('duas abas', 'uma reserva'); casa.nota('balcão e site', `segunda recusada com texto genérico: “${texto.split('\n')[0]}”`);
});

test('06 Retry: clique duplo e resposta perdida', async ({ casa }) => {
  const d = await casa.dono(); await casa.abrir(d.ctx, '2027-03-12', 9, 10); const [a, b] = await Promise.all([casa.cliente('Ana Fictícia'), casa.cliente('Bento Fictício')]);
  await a.page.goto('/reservar'); await hora(a.page, 9).click(); await a.page.locator('.reserva-painel .marcar input').check(); await a.page.getByRole('button', { name: 'Confirmar horário' }).dblclick(); await expect(a.page.locator('h1')).toHaveText(RESERVADO);
  await b.page.goto('/reservar'); await hora(b.page, 10).click(); let cortes = 0;
  await b.page.route('**/api/bookings', async (r) => { if (cortes++) return r.continue(); await r.fetch(); await r.abort('connectionreset'); });
  await b.page.getByRole('button', { name: 'Confirmar horário' }).click(); const de_novo = b.page.getByRole('button', { name: 'Verificar minha reserva' }); await expect(de_novo).toBeVisible(); expect(await casa.conta('bookings')).toBe(2);
  await de_novo.click(); await expect(b.page.locator('h1')).toHaveText(RESERVADO); expect(await casa.conta('bookings')).toBe(2);
  const tarefas = await casa.sql<{ n: string }>('SELECT count(*) AS n FROM outbox GROUP BY booking_id'); expect(tarefas.map((x) => Number(x.n))).toEqual([2]);
  const s = (await casa.vagas('2027-03-12', [10]))[0]!, k = randomUUID(); const c = await casa.cliente('Davi Fictício'); const r = await casa.reservar(c.ctx, { ...s, version: 0 }, k, false); expect([409, 422]).toContain(r.status());
  casa.nota('banco', '2 reservas para 2 clientes, 2 tarefas de lembrete (24 h e 3 h) só para quem autorizou');
});

test('07 Cancelamento', async ({ casa }) => {
  const d = await casa.dono(); const [s] = await casa.abrir(d.ctx, AMANHA, 14, 15); const a = await casa.cliente('Ana Fictícia'); const v = await casa.visitante(); await casa.reservar(a.ctx, s!);
  await Promise.all([a.page.goto('/minha-conta'), v.goto('/reservar')]); await expect(hora(v, 15)).toBeVisible(); await expect(hora(v, 14)).toHaveCount(0);
  await a.page.getByRole('button', { name: 'Cancelar horário' }).click(); const t = await propagacao(() => a.page.locator('dialog[open]').getByRole('button', { name: 'Cancelar horário' }).click(), () => expect(hora(v, 14)).toBeVisible());
  casa.nota('dia aberto', `a vaga voltou para outro cliente em ${t[0]} ms`);
  // Dia bloqueado: a vaga cancelada continua indisponível.
  const [s2] = await casa.vagas(AMANHA, [14]); await casa.reservar(a.ctx, s2!); const dia = (await (await d.ctx.request.get(`${casa.painel}/api/admin/horarios?date=${AMANHA}`)).json()) as { day: { dayVersion: number } };
  expect((await casa.envia(d.ctx, 'POST', '/api/admin/horarios/dia', { date: AMANHA, closed: true, dayVersion: dia.day.dayVersion })).ok()).toBe(true); await expect(v.locator('.hora')).toHaveCount(0);
  await a.page.reload(); await expect(a.page.locator('.comprovante-hora')).toContainText('14h às 15h'); await a.page.getByRole('button', { name: 'Cancelar horário' }).click(); await a.page.locator('dialog[open]').getByRole('button', { name: 'Cancelar horário' }).click(); await expect(a.page.getByText('Você não tem horário marcado.')).toBeVisible();
  expect(await casa.livres(AMANHA)).toEqual([]); casa.nota('dia bloqueado', 'cancelou, compromisso saiu e a vaga não voltou');
  // Depois do início: o barbeiro cancela e a hora não reaparece.
  const [s3] = await casa.abrir(d.ctx, HOJE, 12); await casa.reservar(a.ctx, s3!); await casa.relogio(`${HOJE} 12:10`); await d.page.goto('/admin'); await d.page.locator('.compromisso').click(); await d.page.getByRole('button', { name: 'Cancelar', exact: true }).click(); await d.page.locator('dialog[open]').getByRole('button', { name: 'Cancelar horário' }).click(); await expect(d.page.getByText('Horário cancelado.')).toBeVisible();
  expect(await casa.livres(HOJE)).toEqual([]); casa.nota('após o início', 'cancelado pelo painel, vaga continua fora do site');
});

test('08 Remarcação', async ({ casa }) => {
  const d = await casa.dono(); const [s14] = await casa.abrir(d.ctx, HOJE, 14, 16, 18); const [a, b] = await Promise.all([casa.cliente('Ana Fictícia'), casa.cliente('Bento Fictício')]); await casa.reservar(a.ctx, s14!); await casa.reservar(b.ctx, (await casa.vagas(HOJE, [18]))[0]!);
  // Exatamente 120 minutos antes: permitido pela tela.
  await casa.relogio(`${HOJE} 12:00`); await a.page.goto('/minha-conta'); await a.page.getByRole('link', { name: 'Remarcar' }).click(); await expect(a.page.locator('h1')).toHaveText('Escolha o novo horário'); await hora(a.page, 16).click(); await a.page.getByRole('button', { name: 'Confirmar troca' }).click(); await expect(a.page.locator('h1')).toHaveText(RESERVADO);
  expect(await casa.livres(HOJE)).toEqual([14]); casa.nota('120 min exatos', 'trocou de 14h para 16h e a 14h voltou');
  // Destino ocupado: mantém a original.
  const r = (await casa.sql<{ id: string; version: number }>(`SELECT b.id, b.version FROM bookings b JOIN slots s ON s.id = b.slot_id WHERE s.local_hour = 16`))[0]!; const s18 = (await casa.vagas(HOJE, [18]))[0]!;
  const oc = await casa.envia(a.ctx, 'POST', `/api/me/bookings/${r.id}/reschedule`, { version: r.version, slotId: s18.id, slotVersion: s18.version }, randomUUID()); expect(oc.status()).toBe(409); expect(await casa.conta(`bookings b JOIN slots s ON s.id = b.slot_id WHERE b.id = '${r.id}' AND s.local_hour = 16 AND b.status = 'confirmed'`)).toBe(1); casa.nota('destino ocupado', '409 e reserva original intacta');
  // 119 minutos: só o barbeiro.
  await casa.relogio(`${HOJE} 14:01`); await casa.abrir(d.ctx, AMANHA, 9); const s9 = (await casa.vagas(AMANHA, [9]))[0]!; await a.page.goto('/minha-conta'); await expect(a.page.getByRole('link', { name: 'Remarcar' })).toHaveCount(0); await expect(a.page.getByRole('button', { name: 'Cancelar horário' })).toHaveCount(0); await expect(a.page.locator('.proximo')).toContainText('Faltam menos de 2 horas');
  const tarde = await casa.envia(a.ctx, 'POST', `/api/me/bookings/${r.id}/reschedule`, { version: r.version, slotId: s9.id, slotVersion: s9.version }, randomUUID()); const cancela = await casa.envia(a.ctx, 'POST', `/api/me/bookings/${r.id}/cancel`, { version: r.version }, randomUUID()); expect(tarde.ok()).toBe(false); expect(cancela.ok()).toBe(false); casa.nota('119 min', `troca ${tarde.status()}, cancelamento ${cancela.status()}, contato do barbeiro na tela`);
  await d.page.goto('/admin'); await d.page.locator('.compromisso', { hasText: 'Ana' }).click(); await d.page.getByRole('button', { name: 'Remarcar' }).click(); const f = d.page.locator('dialog[open]'); await f.locator('.cal-dias button').nth(1).click(); await f.locator('.hora', { hasText: '09h' }).click(); await f.getByRole('button', { name: /Trocar para/ }).click(); await expect(d.page.getByText('Remarcado para')).toBeVisible(); await expect(a.page.locator('.comprovante-hora')).toContainText('09h às 10h'); casa.nota('pelo painel', 'barbeiro remarcou e a conta do cliente atualizou sozinha');
});