'use client';
import { useRef, type PointerEvent } from 'react';
import type { Service } from '@/domain/content';
import { useServicePreview } from '@/hooks/useServicePreview';
import { brl } from '@/lib/time';

const ALT = { tesoura: 'Tesoura', maquina: 'Máquina de corte', pincel: 'Pincel de barba', navalha: 'Navalha', pente: 'Pente', nenhuma: '' };
type Item = Pick<Service, 'id' | 'name' | 'description' | 'priceCents' | 'tool'>;

export function Servicos({ services }: { services: Item[] }) {
  const { active, bind } = useServicePreview(); const tools = useRef<HTMLDivElement>(null);
  const current = services[Math.min(active, services.length - 1)]; const kinds = [...new Set(services.map((s) => s.tool).filter((t) => t !== 'nenhuma'))];
  // Até 4° de inclinação, só com mouse.
  const tilt = (e: PointerEvent<HTMLElement>) => { const t = tools.current; if (!t || e.pointerType !== 'mouse') return; const b = e.currentTarget.getBoundingClientRect(); t.style.setProperty('--ry', `${(((e.clientX - b.left) / b.width) * 8 - 4).toFixed(2)}deg`); t.style.setProperty('--rx', `${(4 - ((e.clientY - b.top) / b.height) * 8).toFixed(2)}deg`); };
  const level = () => { tools.current?.style.setProperty('--ry', '0deg'); tools.current?.style.setProperty('--rx', '0deg'); };
  return (
    <section id="servicos" className="servicos" aria-labelledby="t-servicos" tabIndex={-1}>
      <div className="grade" onPointerMove={tilt} onPointerLeave={level}>
        <div className="servicos-titulo"><h2 id="t-servicos">O que <b>fazemos</b></h2></div>
        {services.length > 1 && (
          <ol className="cardapio">{services.map((s, i) => (
            <li key={s.id} data-ativo={i === active || undefined}>
              <button type="button" {...bind(i)} aria-pressed={i === active}><span className="cardapio-n" aria-hidden="true">{i + 1}</span><span className="cardapio-nome">{s.name}</span><span className="cardapio-desc">{s.description}</span><span className="cardapio-preco num">{brl(s.priceCents)}</span></button>
            </li>))}</ol>)}
        {services.length === 1 && <div className="unico"><p className="unico-nome">{services[0]!.name}</p>{services[0]!.description && <p className="unico-desc">{services[0]!.description}</p>}<p className="unico-preco num">{brl(services[0]!.priceCents)}</p></div>}
        {services.length === 0 && <p className="servicos-vazio">O cardápio está sendo atualizado. A agenda continua aberta.</p>}
        { }
        <div className="ferramentas" ref={tools} aria-hidden={kinds.length ? undefined : true}>{kinds.map((k) => <img key={k} src={`/cena/ferramentas/${k}.webp?v=1`} alt={current?.tool === k ? ALT[k] : ''} width={900} height={900} loading="lazy" decoding="async" data-ativo={current?.tool === k || undefined} />)}</div>
        { }
        <div className="servicos-pe"><p>Você reserva a hora e decide o serviço aqui.</p><a href="#agenda" className="bt bt-azul bt-grande">Ver horários</a></div>
      </div>
    </section>
  );
}