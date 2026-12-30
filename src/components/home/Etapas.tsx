'use client';
import { useState } from 'react';

const STEPS = [
  ['conversa', 'A conversa', 'Você senta, mostra uma referência ou só conta como costuma usar. O serviço é combinado aqui, sem pressa.'],
  ['corte', 'O corte', 'Tesoura, máquina ou as duas. Sempre a mesma pessoa, do começo ao fim da sua hora.'],
  ['contorno', 'O contorno', 'Nuca, costeleta e linha da testa. O detalhe que segura o corte por mais tempo.'],
  ['acabamento', 'O acabamento', 'Espelho atrás, ajuste final e produto se você quiser. O pagamento é feito no balcão.'],
] as const;

export function Etapas({ nome, mensagem, retrato }: { nome: string; mensagem: string; retrato: { id: string; alt: string } | null }) {
  const [open, setOpen] = useState(0);
  return (
    <section id="atendimento" className="etapas" aria-labelledby="t-etapas">
      <div className="etapas-topo"><h2 id="t-etapas">Na cadeira do <b>{nome}</b></h2>{mensagem && <blockquote>{retrato &&   <img src={`/midia/${retrato.id}/480`} alt={retrato.alt} width={96} height={96} loading="lazy" />}<p>{mensagem}</p></blockquote>}</div>
      <div className="paineis">{STEPS.map(([k, title, text], i) => (
        <div className="painel" key={k} data-aberto={i === open || undefined} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOpen(i); }}>
          { }
          <img src={`/cena/cenas/${k}.webp?v=1`} alt="" width={900} height={1200} loading="lazy" decoding="async" />
          <i className="arandela" aria-hidden="true" />
          <h3><button type="button" aria-expanded={i === open} aria-controls={`etapa-${k}`} onClick={() => setOpen(i)} onFocus={() => setOpen(i)}><span className="num" aria-hidden="true">{i + 1}</span>{title}</button></h3>
          <p id={`etapa-${k}`} hidden={i !== open}>{text}</p>
        </div>))}</div>
      <p className="credito">Interpretação artística do interior</p>
    </section>
  );
}