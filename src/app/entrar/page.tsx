import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AcessoPagina } from '@/components/Acesso';
import { Topo } from '@/components/Topo';
import { capital, dateLong, hourRange } from '@/lib/time';
import { me, page, requestedSlot } from '@/server/view';

export const metadata: Metadata = { title: 'Entrar', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, c, wanted] = await Promise.all([me(), page(), requestedSlot((await searchParams).hora)]);
  if (user) redirect(wanted ? `/reservar?hora=${wanted.slot.id}` : '/minha-conta');
  return <><Topo brand={c.brand} logado={false} reservar={!wanted} /><main id="conteudo" className="folha folha-estreita"><h1>Entrar</h1>{wanted ? <p className="destaque">{capital(dateLong(wanted.slot.date))}, {hourRange(wanted.slot.hour)}. Depois de entrar você confere e confirma.</p> : <p>Veja, remarque ou cancele seu horário.</p>}<AcessoPagina modo="entrar" hora={wanted?.slot.id ?? null} /></main></>;
}
