import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { EntrarPainel } from '@/components/admin/EntrarPainel';
import { Topo } from '@/components/Topo';
import { ownerSession } from '@/server/auth';
import { soNoPainel } from '@/server/owner';
import { page } from '@/server/view';
import '@/components/admin/admin.css';

export const metadata: Metadata = { title: 'Entrar no painel', robots: { index: false, follow: false } };
export default async function Page() {
  await soNoPainel(); const [o, c] = await Promise.all([ownerSession(await headers()), page()]); if (o && !o.needsSetup) redirect('/admin');
  return <><Topo brand={c.brand} logado={false} conta={false} /><main id="conteudo" className="folha folha-estreita"><h1>Painel do barbeiro</h1><EntrarPainel inicial={o ? 'ativar' : 'senha'} /></main></>;
}