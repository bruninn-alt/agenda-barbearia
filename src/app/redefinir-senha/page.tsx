import type { Metadata } from 'next';
import { RedefinirForm } from '@/components/Acesso';
import { Topo } from '@/components/Topo';
import { me, page } from '@/server/view';

export const metadata: Metadata = { title: 'Criar nova senha', robots: { index: false, follow: false } };
export default async function Page() {
  const [user, c] = await Promise.all([me(), page()]);
  return <><Topo brand={c.brand} logado={Boolean(user)} /><main id="conteudo" className="folha folha-estreita"><h1>Criar nova senha</h1><p>Escolha uma senha nova para a sua conta.</p><RedefinirForm /></main></>;
}
