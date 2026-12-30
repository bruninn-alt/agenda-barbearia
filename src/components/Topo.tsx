import Link from 'next/link';
import type { PageContent } from '@/lib/content';
import { Assinatura } from './Assinatura';

/** Cabeçalho das páginas de conta e reserva: marca, conta e nada que distraia. */
export function Topo({ brand, logado, reservar = true, conta = true }: { brand: PageContent['brand']; logado: boolean; reservar?: boolean; conta?: boolean }) {
  return (
    <header className="topo">
      <Link href="/" className="topo-marca"><Assinatura brand={brand} /><span className="so-leitor">, página inicial</span></Link>
      {conta && <nav aria-label="Conta">
        <Link href={logado ? '/minha-conta' : '/entrar'}>{logado ? 'Minha conta' : 'Entrar'}</Link>
        {reservar && <Link href="/reservar" className="bt bt-azul bt-curto">Reservar horário</Link>}
      </nav>}
    </header>
  );
}