import { after } from 'next/server';
import { z } from 'zod';
import { notFound } from '@/domain/errors';
import { requestReset, resetPassword, resetSchema, sendVerification, signIn, signInSchema, signOut, signUp, signUpSchema, verifyEmail } from '@/server/accounts';
import { customerSession } from '@/server/auth';
import { body, json, limit, publicRoute } from '@/server/http';

export const POST = publicRoute(async ({ req, params, ip }) => {
  const h = req.headers;
  switch (params.action) {
    case 'sign-up': await limit(`cadastro:${ip}`, 8, 3600); return signUp(h, await body(req, signUpSchema));
    case 'login': await limit(`entrar:${ip}`, 30, 900); return signIn(h, await body(req, signInSchema));
    case 'logout': return signOut(h, 'customer', false);
    case 'logout-all': return signOut(h, 'customer', true);
    case 'verify-email': { await limit(`confirmar:${ip}`, 30, 900); const b = await body(req, z.strictObject({ token: z.string().min(10).max(2000) })); await verifyEmail(b.token); return json({ ok: true }); }
    case 'resend-verification': { const me = await customerSession(h); if (me) await sendVerification(me); return json({ ok: true }); }
    case 'forgot-password': {
      await limit(`recuperar:${ip}`, 10, 3600); const b = await body(req, z.strictObject({ email: z.email('Informe um e-mail válido.').trim().toLowerCase().max(200) })); const copy = new Headers(h);
      // Processado depois da resposta: o tempo não revela se o e-mail existe.
      after(() => requestReset(b.email, copy).catch((e: Error) => console.error('[contas] recuperação', e.name)));
      return json({ ok: true, message: 'Se houver uma conta com este e-mail confirmado, enviaremos um link válido por 15 minutos.' });
    }
    case 'reset-password': { await limit(`redefinir:${ip}`, 20, 3600); const b = await body(req, resetSchema); await resetPassword(b.token, b.senha); return json({ ok: true }); }
    default: throw notFound('Endereço não encontrado.');
  }
});