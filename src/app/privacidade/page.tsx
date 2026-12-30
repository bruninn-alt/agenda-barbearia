import type { Metadata } from 'next';
import { Topo } from '@/components/Topo';
import { addressLine } from '@/lib/content';
import { phoneLabel } from '@/lib/time';
import { me, page } from '@/server/view';

export const metadata: Metadata = { title: 'Privacidade', description: 'Como a Casa Modelo Barbearia usa os dados de quem reserva.', alternates: { canonical: '/privacidade' } };
export default async function Page() {
  const [user, c] = await Promise.all([me(), page()]);
  return (
    <><Topo brand={c.brand} logado={Boolean(user)} /><main id="conteudo" className="folha folha-media texto">
      <h1>Privacidade</h1><p>Usamos só o necessário para marcar o seu horário. Este texto descreve o que o site faz hoje e deve ser revisado pelo responsável da barbearia antes da abertura ao público.</p>
      <h2>O que guardamos e por quê</h2>
      <ul><li><strong>Nome e celular:</strong> identificar quem vai ser atendido e resolver imprevistos.</li><li><strong>E-mail:</strong> confirmar o contato e recuperar a senha.</li><li><strong>Usuário e senha:</strong> acesso à conta. A senha é guardada de forma irreversível.</li><li><strong>Histórico de horários:</strong> mostrar suas visitas a você e ao barbeiro.</li><li><strong>Autorização de lembretes:</strong> só se você marcar a opção. Guardamos número, data, versão do texto e a retirada.</li></ul>
      <h2>Lembretes</h2><p>Com a sua autorização, os lembretes são enviados pela plataforma de WhatsApp da Meta, com seu primeiro nome, data e hora. Você sai quando quiser em Minha conta ou respondendo SAIR.</p>
      <h2>Cookies</h2><p>Só o cookie que mantém você conectado. Não há publicidade nem rastreamento de terceiros.</p>
      <h2>Seus pedidos</h2><p>Para consultar, corrigir ou excluir seus dados, fale com a barbearia: {phoneLabel(c.phone)}, {addressLine(c)}. Alguns registros de atendimento podem ser mantidos pelo prazo que a lei exigir.</p>
    </main></>
  );
}
