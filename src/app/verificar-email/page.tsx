import type { Metadata } from 'next';
import { VerificarEmail } from '@/components/Acesso';
import { Topo } from '@/components/Topo';
import { me, page } from '@/server/view';

export const metadata: Metadata = { title: 'Confirmar e-mail', robots: { index: false, follow: false } };
export default async function Page() {
  const [user, c] = await Promise.all([me(), page()]);
  return <><Topo brand={c.brand} logado={Boolean(user)} /><main id="conteudo" className="folha folha-estreita"><h1>Confirmar e-mail</h1><p>Toque no botão para confirmar que este e-mail é seu.</p><VerificarEmail /></main></>;
}
