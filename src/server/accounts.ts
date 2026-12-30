import { createHash } from 'node:crypto';
import { z } from 'zod';
import { AppError, conflict, invalid } from '@/domain/errors';
import { myReminders, revokeConsent } from '@/domain/reminders';
import { normalizePhone } from '@/lib/time';
import { appUrl, applySessionPolicy, confirmPassword, customerAuth, customerSession, hashPassword, ownerAuth, ownerSession, type CustomerSession } from './auth';
import { one, rows, transaction } from './db';
import { json, limit } from './http';
import { sendMail } from './mail';

const password = z.string().refine((p) => [...p].length >= 15, 'Use pelo menos 15 caracteres. Uma frase funciona bem.').refine((p) => [...p].length <= 128, 'Use até 128 caracteres.');
export const usernameField = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, 'Use de 3 a 30 caracteres: letras sem acento, números, ponto, hífen ou _.');
export const signUpSchema = z.strictObject({
  nome: z.string().trim().min(2, 'Informe seu nome.').max(80), usuario: usernameField, telefone: z.string().max(30), email: z.email('Informe um e-mail válido.').trim().toLowerCase().max(200),
  senha: password, confirmar: z.string().max(200), manter: z.boolean().default(false),
}).refine((d) => d.senha === d.confirmar, { path: ['confirmar'], message: 'As senhas são diferentes.' });
export const signInSchema = z.strictObject({ usuario: z.string().trim().toLowerCase().min(1, 'Informe seu usuário.').max(60), senha: z.string().min(1, 'Informe sua senha.').max(200), manter: z.boolean().default(false) });
export const resetSchema = z.strictObject({ token: z.string().min(10).max(400), senha: password, confirmar: z.string().max(200) }).refine((d) => d.senha === d.confirmar, { path: ['confirmar'], message: 'As senhas são diferentes.' });

const WRONG = () => new AppError(401, 'acesso_negado', 'Usuário ou senha incorretos.');
/** Repassa os cookies da biblioteca e aplica os prazos do servidor à sessão recém-criada. */
async function finish(res: Response, scope: 'customer' | 'owner', persistent: boolean, data: Record<string, unknown> = { ok: true }) {
  const b = (await res.json().catch(() => ({}))) as { token?: string }; const cookies = res.headers.getSetCookie();
  // Ao ativar o segundo fator a biblioteca troca a sessão e só o cookie traz o identificador novo. Ele tem precedência.
  const fresh = cookies.map((c) => /session_token=([^;]+)/.exec(c)?.[1]).filter(Boolean).pop(); const token = fresh ? decodeURIComponent(fresh).split('.')[0] : b.token;
  if (token) await applySessionPolicy(token, scope, persistent);
  const out = json(data); for (const c of cookies) out.headers.append('set-cookie', c);
  return out;
}
const call = async (p: Promise<Response>) => p.catch((e: { statusCode?: number; body?: { code?: string } }) => { if (e.statusCode) return Response.json(e.body ?? {}, { status: e.statusCode }); throw e; });
const dropSession = (id?: string) => (id ? rows('DELETE FROM sessions WHERE id = $1', [id]) : Promise.resolve([]));

// ---------- Cliente ----------
export async function signUp(headers: Headers, d: z.infer<typeof signUpSchema>) {
  const phone = normalizePhone(d.telefone);
  if (!phone || phone.length !== 14) throw new z.ZodError([{ code: 'custom', path: ['telefone'], message: 'Informe o celular com DDD.', input: undefined }]);
  if (await one('SELECT 1 FROM accounts WHERE username = $1', [d.usuario])) throw new z.ZodError([{ code: 'custom', path: ['usuario'], message: 'Este usuário já está em uso. Escolha outro.', input: undefined }]);
  const generic = conflict('cadastro_nao_concluido', 'Não foi possível criar a conta com estes dados. Se você já tem cadastro, entre ou recupere a senha.');
  const res = await call(customerAuth().api.signUpEmail({ body: { name: d.nome, email: d.email, password: d.senha, username: d.usuario, rememberMe: d.manter }, headers, asResponse: true }));
  if (!res.ok) { console.error('[contas] cadastro recusado', res.status); throw generic; }
  const { user } = (await res.clone().json()) as { user: { id: string } };
  try { await rows(`INSERT INTO customers (account_id, name, phone, email, origin) VALUES ($1, $2, $3, $4, 'web')`, [user.id, d.nome, phone, d.email]); } catch (e) { await rows('DELETE FROM accounts WHERE id = $1', [user.id]); throw e; }
  return finish(res, 'customer', d.manter);
}

export async function signIn(headers: Headers, d: z.infer<typeof signInSchema>) {
  await limit(`entrar:conta:${d.usuario}`, 10, 900);
  const acc = await one<{ role: string }>('SELECT role FROM accounts WHERE username = $1', [d.usuario]);
  // Usuário inexistente e conta do barbeiro custam o mesmo tempo e recebem a mesma resposta.
  if (acc?.role !== 'customer') { await hashPassword(d.senha); throw WRONG(); }
  const old = await customerSession(headers);
  const res = await call(customerAuth().api.signInUsername({ body: { username: d.usuario, password: d.senha, rememberMe: d.manter }, headers, asResponse: true }));
  if (!res.ok) throw WRONG();
  await dropSession(old?.sessionId); return finish(res, 'customer', d.manter);
}
export async function signOut(headers: Headers, scope: 'customer' | 'owner', all: boolean) {
  const s = scope === 'owner' ? await ownerSession(headers) : await customerSession(headers);
  if (s) await rows(all ? 'DELETE FROM sessions WHERE "userId" = $1' : 'DELETE FROM sessions WHERE id = $1', [all ? s.accountId : s.sessionId]);
  const res = await call((scope === 'owner' ? ownerAuth() : customerAuth()).api.signOut({ headers, asResponse: true }) as Promise<Response>);
  return finish(new Response('{}', { headers: res.headers }), scope, false);
}

export async function verifyEmail(token: string) {
  const res = await call(customerAuth().api.verifyEmail({ query: { token }, asResponse: true }) as Promise<Response>);
  if (!res.ok) throw invalid('link_invalido', 'Este link expirou ou já foi usado. Peça outro em Minha conta.');
}
export async function sendVerification(me: CustomerSession) {
  if (me.emailVerified) return;
  await limit(`verificar:${me.accountId}`, 4, 3600);
  await customerAuth().api.sendVerificationEmail({ body: { email: me.email } });
}
/** Só e-mail verificado recebe o link. Quem chama não descobre se o cadastro existe. */
export async function requestReset(email: string, headers: Headers) {
  await limit(`recuperar:${createHash('sha256').update(email).digest('base64url').slice(0, 22)}`, 4, 3600);
  const acc = await one<{ id: string }>(`SELECT id FROM accounts WHERE email = $1 AND "emailVerified" AND role = 'customer'`, [email]);
  if (acc) await customerAuth().api.requestPasswordReset({ body: { email }, headers });
}
export async function resetPassword(token: string, senha: string) {
  // Dois usos simultâneos do mesmo link passam em fila: o segundo já não encontra o token.
  await transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 7))', [createHash('sha256').update(token).digest('hex')]);
    const res = await call(customerAuth().api.resetPassword({ body: { token, newPassword: senha }, asResponse: true }) as Promise<Response>);
    if (!res.ok) throw invalid('link_invalido', 'Este link expirou ou já foi usado. Peça um novo.');
  });
}

export async function profile(me: CustomerSession) {
  const c = await one<{ name: string; phone: string; username: string; email: string; verified: boolean }>('SELECT c.name, c.phone, a.username, a.email, a."emailVerified" AS verified FROM accounts a JOIN customers c ON c.account_id = a.id WHERE a.id = $1', [me.accountId]);
  if (!c) throw new AppError(403, 'cadastro_incompleto', 'Complete seu cadastro.');
  return { name: c.name, phone: c.phone, username: c.username, email: c.email, emailVerified: c.verified, reminders: await myReminders(me.accountId) };
}
export type Profile = Awaited<ReturnType<typeof profile>>;
export const rename = (me: CustomerSession, name: string) => transaction(async (tx) => { await tx.query('UPDATE accounts SET name = $2, "updatedAt" = now() WHERE id = $1', [me.accountId, name]); await tx.query('UPDATE customers SET name = $2, updated_at = now() WHERE account_id = $1', [me.accountId, name]); });
export async function changePhone(me: CustomerSession, raw: string, pass: string) {
  const phone = normalizePhone(raw); if (!phone || phone.length !== 14) throw invalid('telefone_invalido', 'Informe o celular com DDD.');
  await confirmPassword(me.accountId, pass);
  await transaction(async (tx) => {
    const c = (await tx.query<{ id: string; phone: string }>('SELECT id, phone FROM customers WHERE account_id = $1 FOR UPDATE', [me.accountId])).rows[0]; if (!c || c.phone === phone) return;
    await tx.query('UPDATE customers SET phone = $2, updated_at = now() WHERE id = $1', [c.id, phone]);
    // A adesão valia para o número antigo. O cliente decide de novo para o novo número.
    await revokeConsent(tx, [c.id], 'numero_alterado');
  });
}
export async function changeEmail(me: CustomerSession, raw: string, pass: string) {
  const email = raw.trim().toLowerCase(); await confirmPassword(me.accountId, pass); if (email === me.email) return;
  if (await one('SELECT 1 FROM accounts WHERE email = $1', [email])) throw conflict('email_indisponivel', 'Não foi possível usar este e-mail. Tente outro.');
  await transaction(async (tx) => { await tx.query('UPDATE accounts SET email = $2, "emailVerified" = false, "updatedAt" = now() WHERE id = $1', [me.accountId, email]); await tx.query('UPDATE customers SET email = $2, updated_at = now() WHERE account_id = $1', [me.accountId, email]); });
  await customerAuth().api.sendVerificationEmail({ body: { email } });
  if (me.emailVerified) await sendMail(me.email, 'Seu e-mail foi alterado', `Olá, ${me.name}.\n\nO e-mail da sua conta na Casa Modelo foi trocado. Se não foi você, fale com a barbearia: ${appUrl()}`);
}
export async function changePassword(me: { accountId: string; sessionId: string }, nova: string, atual: string) {
  const p = password.safeParse(nova); if (!p.success) throw invalid('senha_fraca', p.error.issues[0]!.message);
  await confirmPassword(me.accountId, atual);
  await rows(`UPDATE credentials SET password = $2, "updatedAt" = now() WHERE "userId" = $1 AND "providerId" = 'credential'`, [me.accountId, await hashPassword(nova)]);
  await rows('DELETE FROM sessions WHERE "userId" = $1 AND id <> $2', [me.accountId, me.sessionId]);
}

// ---------- Barbeiro ----------
export async function ownerSignIn(headers: Headers, d: z.infer<typeof signInSchema>) {
  await limit(`painel:conta:${d.usuario}`, 8, 900);
  const acc = await one<{ role: string }>('SELECT role FROM accounts WHERE username = $1', [d.usuario]);
  if (acc?.role !== 'owner') { await hashPassword(d.senha); throw WRONG(); }
  const old = await ownerSession(headers);
  const res = await call(ownerAuth().api.signInUsername({ body: { username: d.usuario, password: d.senha, rememberMe: true }, headers, asResponse: true }) as Promise<Response>);
  if (!res.ok) throw WRONG();
  await dropSession(old?.sessionId);
  const b = (await res.clone().json()) as { twoFactorRedirect?: boolean };
  return finish(res, 'owner', false, { ok: true, secondFactor: Boolean(b.twoFactorRedirect) });
}
export async function ownerSecondFactor(headers: Headers, code: string, backup: boolean) {
  // Tentativas por desafio e bloqueio da conta ficam com a biblioteca. O limite por endereço está na rota: um limite global deixaria qualquer pessoa trancar o painel.
  const res = await call((backup ? ownerAuth().api.verifyBackupCode({ body: { code, trustDevice: false }, headers, asResponse: true }) : ownerAuth().api.verifyTOTP({ body: { code, trustDevice: false }, headers, asResponse: true })) as Promise<Response>);
  if (!res.ok) throw new AppError(401, 'codigo_invalido', 'Código incorreto ou expirado.');
  return finish(res, 'owner', false);
}
export async function ownerEnroll(headers: Headers, pass: string) {
  const me = await ownerSession(headers); if (!me) throw new AppError(401, 'entre_primeiro', 'Entre no painel.');
  await confirmPassword(me.accountId, pass);
  const r = await ownerAuth().api.enableTwoFactor({ body: { password: pass }, headers }) as { totpURI: string; backupCodes: string[] };
  const { default: QR } = await import('qrcode');
  return { uri: r.totpURI, secret: new URL(r.totpURI).searchParams.get('secret') ?? '', qr: await QR.toDataURL(r.totpURI, { margin: 1, width: 220 }), backupCodes: r.backupCodes };
}
