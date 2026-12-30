import { z } from 'zod';
import { changeEmail, changePassword, changePhone, profile, rename } from '@/server/accounts';
import { body, customerRoute, json, limit } from '@/server/http';

const schema = z.discriminatedUnion('campo', [
  z.strictObject({ campo: z.literal('nome'), nome: z.string().trim().min(2, 'Informe seu nome.').max(80) }),
  z.strictObject({ campo: z.literal('telefone'), telefone: z.string(), senhaAtual: z.string().max(200) }),
  z.strictObject({ campo: z.literal('email'), email: z.email('Informe um e-mail válido.').max(200), senhaAtual: z.string().max(200) }),
  z.strictObject({ campo: z.literal('senha'), nova: z.string(), senhaAtual: z.string().max(200) }),
]);
export const GET = customerRoute(async ({ me }) => json(await profile(me)));
export const PATCH = customerRoute(async ({ req, me }) => {
  const b = await body(req, schema); await limit(`dados:${me.accountId}`, 12, 900);
  if (b.campo === 'nome') await rename(me, b.nome);
  else if (b.campo === 'telefone') await changePhone(me, b.telefone, b.senhaAtual);
  else if (b.campo === 'email') await changeEmail(me, b.email, b.senhaAtual);
  else await changePassword(me, b.nova, b.senhaAtual);
  return json(await profile(me));
});