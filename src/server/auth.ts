import { hash, verify } from '@node-rs/argon2';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { twoFactor, username } from 'better-auth/plugins';
import { AppError } from '@/domain/errors';
import { appUrl, painelUrl } from '@/lib/enderecos';
import { one, pool, rows } from './db';
import { sendMail } from './mail';

// Argon2id com o perfil recomendado pela OWASP (19 MiB, 2 iterações).
const ARGON = { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
export const hashPassword = (p: string) => hash(p.normalize('NFKC'), ARGON);
export const verifyPassword = (h: string, p: string) => verify(h, p.normalize('NFKC')).catch(() => false);

export { appUrl };
const secret = () => {
  const s = process.env.AUTH_SECRET ?? '';
  if (s.length < 32) throw new Error('AUTH_SECRET ausente ou curto. Gere um valor aleatório (veja .env.example).');
  return s;
};
const DAY = 86400;

function options(kind: 'customer' | 'owner') {
  const base = kind === 'owner' ? painelUrl() : appUrl();
  return {
    appName: 'Casa Modelo', baseURL: base, basePath: kind === 'owner' ? '/api/admin/conta' : '/api/auth', secret: secret(), database: pool(), trustedOrigins: [base],
    user: { modelName: 'accounts', additionalFields: { role: { type: 'string', required: false, input: false, defaultValue: 'customer' } } },
    session: {
      modelName: 'sessions', expiresIn: kind === 'owner' ? 12 * 3600 : 30 * DAY, disableSessionRefresh: true,
      additionalFields: { scope: { type: 'string', required: false, input: false, defaultValue: 'customer' }, persistent: { type: 'boolean', required: false, input: false, defaultValue: false } },
    },
    account: { modelName: 'credentials' },
    // Tokens de recuperação ficam no banco apenas como resumo criptográfico.
    verification: { modelName: 'verification_tokens', storeIdentifier: 'hashed' },
    emailAndPassword: {
      enabled: true, disableSignUp: kind === 'owner', minPasswordLength: 15, maxPasswordLength: 128, autoSignIn: true, password: { hash: hashPassword, verify: ({ hash: h, password }) => verifyPassword(h, password) },
      revokeSessionsOnPasswordReset: true, resetPasswordTokenExpiresIn: 15 * 60,
      sendResetPassword: async ({ user, token }) => { await sendMail(user.email, 'Redefinir sua senha', `Olá, ${user.name}.\n\nPara criar uma nova senha, abra o link abaixo em até 15 minutos:\n${appUrl()}/redefinir-senha#token=${encodeURIComponent(token)}\n\nSe não foi você, ignore este e-mail. Sua senha continua a mesma.`); },
    },
    emailVerification: {
      sendOnSignUp: kind === 'customer', expiresIn: DAY, autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, token }) => { await sendMail(user.email, 'Confirme seu e-mail', `Olá, ${user.name}.\n\nConfirme seu e-mail para poder recuperar a senha quando precisar:\n${appUrl()}/verificar-email#token=${encodeURIComponent(token)}\n\nO link vale por 24 horas.`); },
    },
    advanced: { cookiePrefix: kind === 'owner' ? 'ag-painel' : 'ag', useSecureCookies: base.startsWith('https://'), defaultCookieAttributes: { sameSite: 'lax', httpOnly: true, path: '/' } },
    rateLimit: { enabled: false }, // o limite próprio vive no PostgreSQL e vale entre instâncias
    logger: { level: 'error', log: (_l, m) => console.error('[contas]', String(m).slice(0, 200)) },
  } satisfies BetterAuthOptions;
}

const usernameRule = () => username({ minUsernameLength: 3, maxUsernameLength: 30, usernameValidator: (v) => /^[a-z0-9._-]+$/.test(v), usernameNormalization: (v) => v.trim().toLowerCase() });
const makeCustomer = () => betterAuth({ ...options('customer'), plugins: [usernameRule()] });
const makeOwner = () => betterAuth({ ...options('owner'), plugins: [usernameRule(), twoFactor({ issuer: 'Casa Modelo · Painel', twoFactorTable: 'two_factor' })] });

const g = globalThis as unknown as { __dfCustomer?: ReturnType<typeof makeCustomer>; __dfOwner?: ReturnType<typeof makeOwner> };
export const customerAuth = () => (g.__dfCustomer ??= makeCustomer());
export const ownerAuth = () => (g.__dfOwner ??= makeOwner());

// ---------- Prazos de sessão aplicados no servidor ----------
/** Cliente: 12h sem “manter conectado”; com ele, 14 dias sem uso e 30 no total. Barbeiro: 4h sem uso e 12h no total. */
export async function applySessionPolicy(token: string, scope: 'customer' | 'owner', persistent: boolean) {
  const idle = scope === 'owner' ? '4 hours' : persistent ? '14 days' : '12 hours';
  await rows(`UPDATE sessions SET scope = $2, persistent = $3, "expiresAt" = now() + $4::interval, "updatedAt" = now() WHERE token = $1`, [token, scope, persistent, idle]);
}
async function slide(id: string, scope: string, persistent: boolean, updatedAt: Date) {
  const every = scope === 'owner' ? 5 * 60_000 : DAY * 1000; if (Date.now() - updatedAt.getTime() < every || (scope !== 'owner' && !persistent)) return;
  const [idle, total] = scope === 'owner' ? ['4 hours', '12 hours'] : ['14 days', '30 days'];
  await rows(`UPDATE sessions SET "expiresAt" = least(now() + $2::interval, "createdAt" + $3::interval), "updatedAt" = now() WHERE id = $1`, [id, idle, total]);
}

export type CustomerSession = { accountId: string; sessionId: string; token: string; name: string; username: string; email: string; emailVerified: boolean };
export async function customerSession(headers: Headers): Promise<CustomerSession | null> {
  const s = await customerAuth().api.getSession({ headers }).catch(() => null);
  if (!s || s.session.scope !== 'customer' || s.user.role !== 'customer') return null;
  await slide(s.session.id, 'customer', Boolean(s.session.persistent), new Date(s.session.updatedAt));
  return { accountId: s.user.id, sessionId: s.session.id, token: s.session.token, name: s.user.name, username: s.user.username ?? '', email: s.user.email, emailVerified: s.user.emailVerified };
}

export const twoFactorRequired = () => process.env.OWNER_2FA !== 'optional';
export type OwnerSession = { accountId: string; sessionId: string; token: string; name: string; needsSetup: boolean };
export async function ownerSession(headers: Headers): Promise<OwnerSession | null> {
  const s = await ownerAuth().api.getSession({ headers }).catch(() => null);
  if (!s || s.session.scope !== 'owner' || s.user.role !== 'owner') return null;
  await slide(s.session.id, 'owner', false, new Date(s.session.updatedAt));
  return { accountId: s.user.id, sessionId: s.session.id, token: s.session.token, name: s.user.name, needsSetup: twoFactorRequired() && !s.user.twoFactorEnabled };
}

export async function confirmPassword(accountId: string, password: string) {
  const c = await one<{ password: string }>(`SELECT password FROM credentials WHERE "userId" = $1 AND "providerId" = 'credential'`, [accountId]);
  if (!c || !(await verifyPassword(c.password, password))) throw new AppError(403, 'senha_incorreta', 'Senha atual incorreta.');
}
