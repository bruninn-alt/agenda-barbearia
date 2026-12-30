import Link from 'next/link';

export default function NotFound() { return <main id="conteudo" className="folha folha-estreita"><p className="olho">Endereço não encontrado</p><h1>Esta porta não abre</h1><p>O link pode ter mudado. A agenda e a página inicial continuam no lugar.</p><p className="acoes"><Link className="bt bt-azul" href="/reservar">Ver horários</Link><Link className="bt bt-linha" href="/">Página inicial</Link></p></main>; }
