import { z } from 'zod';
import { AppError, notFound } from '@/domain/errors';
import { changePassword, ownerEnroll, ownerSecondFactor, ownerSignIn, signInSchema, signOut } from '@/server/accounts';
import { ownerSession } from '@/server/auth';
import { body, json, limit, publicRoute } from '@/server/http';

const code = z.strictObject({ code: z.string().trim().min(6, 'Informe o código.').max(24), backup: z.boolean().default(false) });
export const POST = publicRoute(async ({ req, params, ip }) => {
  const h = req.headers;
  switch (params.action) {
    case 'login': await limit(`painel:${ip}`, 20, 900); return ownerSignIn(h, await body(req, signInSchema));
    case 'code': { await limit(`painel:codigo:${ip}`, 12, 900); const b = await body(req, code); return ownerSecondFactor(h, b.backup ? b.code : b.code.replace(/\s/g, ''), b.backup); }
    case 'enroll': { await limit('painel:ativar', 10, 900); const b = await body(req, z.strictObject({ senha: z.string().max(200) })); return json(await ownerEnroll(h, b.senha)); }
    case 'password': {
      const me = await ownerSession(h); if (!me || me.needsSetup) throw new AppError(401, 'entre_primeiro', 'Entre no painel.'); await limit('painel:senha', 8, 900);
      const b = await body(req, z.strictObject({ nova: z.string(), senhaAtual: z.string().max(200) })); await changePassword(me, b.nova, b.senhaAtual); return json({ ok: true });
    }
    case 'logout': return signOut(h, 'owner', false);
    case 'logout-all': return signOut(h, 'owner', true);
    default: throw notFound('Endereço não encontrado.');
  }
});