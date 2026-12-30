import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { lugar } from '@/lib/enderecos';
import { ownerSession } from './auth';

/** O proxy já barra o painel fora do endereço dele. Aqui a regra vale mesmo que ele falhe. */
export async function soNoPainel() { if (lugar((await headers()).get('host')) === 'site') notFound(); }

/** Guarda das telas do painel. A API repete a conferência em cada chamada. */
export async function requireOwner() {
  await soNoPainel(); const o = await ownerSession(await headers()); if (!o || o.needsSetup) redirect('/admin/entrar'); return o;
}