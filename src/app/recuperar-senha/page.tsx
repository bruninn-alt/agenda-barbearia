import type { Metadata } from 'next';
import { RecuperarForm } from '@/components/Acesso';
import { Topo } from '@/components/Topo';
import { me, page } from '@/server/view';

export const metadata: Metadata = { title: 'Recuperar senha', robots: { index: false, follow: false } };
export default async function Page() {
  const [user, c] = await Promise.all([me(), page()]);
  return <><Topo brand={c.brand} logado={Boolean(user)} /><main id="conteudo" className="folha folha-estreita"><h1>Recuperar senha</h1><p>Informe o e-mail confirmado da sua conta. O link vale por 15 minutos e só pode ser usado uma vez.</p><RecuperarForm /></main></>;
}
