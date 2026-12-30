import Link from 'next/link';
import type { Availability } from '@/domain/agenda';
import type { Service } from '@/domain/content';
import { addressLine, hoursLabel, type PageContent } from '@/lib/content';
import { phoneLabel } from '@/lib/time';
import { AgendaViva, ProximaHora } from './AgendaViva';
import { Cabecalho } from './Cabecalho';
import { Entrada } from './Entrada';
import { Etapas } from './Etapas';
import { Aberto, Copiar } from './Local';
import { Numero } from './Numero';
import { Bolinha } from './Bolinha';
import { Servicos } from './Servicos';
import { Trabalhos } from './Trabalhos';
import './home.css';
import './movimento.css';

const letras = (t: string) => [...t].map((l, i) => <i key={i}>{l}</i>);
/** Só fatos já publicados: nome, endereço e bairro. */
function Corrido({ c }: { c: PageContent }) {
  const frase = [`${c.brand.first} ${c.brand.second}`, c.address.street, c.address.district];
  return <div className="corrido" aria-hidden="true"><div className="corrido-poste" /><div className="corrido-texto">{[0, 1, 2].flatMap((v) => frase.flatMap((t, i) => [i ? <span key={`${v}${i}`}>{t}</span> : <b key={`${v}${i}`}>{t}</b>, <i key={`${v}${i}p`} />]))}</div></div>;
}
/** A mesma composição serve à página publicada e à prévia do rascunho no painel. */
export function Pagina({ c, services, agenda, logado }: { c: PageContent; services: Service[]; agenda: Availability; logado: boolean }) {
  const tel = `tel:${c.phone}`; const number = /\d+/.exec(c.address.street)?.[0] ?? ''; const p = c.professional;
  return (
    <><span id="inicio" /><Bolinha /><div className="leitura" aria-hidden="true"><i /></div><Cabecalho brand={c.brand} logado={logado} trabalhos={c.gallery.length > 0} />
      <main id="conteudo">
        <Entrada content={c} proximo={<ProximaHora initial={agenda} />}><Servicos services={services.map(({ id, name, description, priceCents, tool }) => ({ id, name, description, priceCents, tool }))} /></Entrada>
        <AgendaViva initial={agenda} phone={c.phone} />
        <Corrido c={c} />
        <Etapas nome={p.name} mensagem={p.message} retrato={p.portraitId ? { id: p.portraitId, alt: p.portraitAlt } : null} />
        {c.gallery.length > 0 && <Trabalhos photos={c.gallery} />}
        <section id="local" className="local" aria-labelledby="t-local">
          <div className="ladrilhos" aria-hidden="true">{Array.from({ length: 22 }, (_, i) => <i key={i} />)}</div>
          <div className="grade">
            <Numero n={number} />
            <div className="local-dados"><h2 id="t-local">{c.address.district}, <b>número {number}</b></h2><address>{addressLine(c)}</address>
              <p className="acoes"><a className="bt bt-azul" href={c.address.mapsUrl} target="_blank" rel="noopener noreferrer">Como chegar</a><Copiar text={addressLine(c)} /></p>
              {c.about && <p>{c.about}</p>}
              <dl className="ficha">
                <div><dt>Telefone</dt><dd><a href={tel}>{phoneLabel(c.phone)}</a></dd></div>
                {c.whatsapp && <div><dt>WhatsApp</dt><dd><a href={`https://wa.me/${c.whatsapp.slice(1)}`} target="_blank" rel="noopener noreferrer">{phoneLabel(c.whatsapp)}</a></dd></div>}
                {c.instagram && <div><dt>Instagram</dt><dd><a href={`https://www.instagram.com/${c.instagram}/`} target="_blank" rel="noopener noreferrer">@{c.instagram}</a></dd></div>}
                <div><dt>Expediente</dt><dd><ul className="expediente">{hoursLabel(c).map((h) => <li key={h.days}><span>{h.days}</span><span className="num">{h.time}</span></li>)}</ul>{c.hoursNote && <small>{c.hoursNote}</small>}<Aberto hours={c.hours} now={agenda.now} /></dd></div>
                {c.address.reviewsUrl && <div><dt>Avaliações</dt><dd><a href={c.address.reviewsUrl} target="_blank" rel="noopener noreferrer">Ler no Google</a></dd></div>}
              </dl></div>
          </div>
          {c.faq.length > 0 && <div className="grade perguntas"><h2>Antes de <b>vir</b></h2><div>{c.faq.map((f) => <details key={f.q} name="perguntas"><summary>{f.q}</summary><p>{f.a}</p></details>)}</div></div>}
        </section>
      </main>
      <footer className="rodape">
        <div className="grade rodape-acao"><p>Uma hora inteira, uma cadeira, um barbeiro.</p><Link href="/reservar" className="bt bt-claro bt-grande">Reservar horário</Link></div>
        <p className="letreiro-final" aria-hidden="true"><span>{letras(c.brand.first.split(' ')[0] ?? '')}</span><b>{letras(c.brand.first.split(' ').slice(1).join(' '))}</b></p>
        <div className="grade rodape-pe"><p>{c.brand.first} {c.brand.second} · {addressLine(c)}</p><nav aria-label="Rodapé"><Link href="/privacidade">Privacidade</Link></nav></div>
      </footer></>
  );
}