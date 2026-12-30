'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Availability, FreeSlot } from '@/domain/agenda';
import { useLiveAvailability } from '@/hooks/useLiveAvailability';
import { addDays, capital, dateLong, dayDiff, dayNumber, hourLabel, monthShort, relativeDay, weekdayShort } from '@/lib/time';

type Props = { initial: Availability; dia?: string | null; escolhido?: string | null; ocupado?: boolean; render?: (s: FreeSlot) => ReactNode; onEscolher?: (s: FreeSlot) => void; href?: (s: FreeSlot) => string; contato?: ReactNode };

/** Mesma agenda na página inicial (links), na reserva e na remarcação (botões). */
export function Calendario({ initial, dia, escolhido, onEscolher, href, contato }: Props) {
  const live = useLiveAvailability(initial);
  const [picked, setPicked] = useState<string | null>(dia ?? null);
  const list = useRef<HTMLDivElement>(null); const focused = useRef(false);
  // Sem escolha da pessoa, abre no primeiro dia com vaga.
  const date = picked && picked >= live.today ? picked : live.next?.date ?? live.today;
  const inStrip = (d: string) => { const n = dayDiff(live.from, d); return n >= 0 && n < 7; };
  const go = (d: string, pin = true) => { if (pin) setPicked(d); if (!inStrip(d)) live.show(d); };
  useEffect(() => { if (!inStrip(date) && !live.loading) live.show(date); }, [date, live.from]); // eslint-disable-line react-hooks/exhaustive-deps
  const slots = live.slots[date]; const hours = slots ?? [];
  // Se a hora em foco sumir, o foco fica no grupo em vez de se perder no topo da página.
  useEffect(() => { if (focused.current && list.current && !list.current.contains(document.activeElement)) list.current.focus({ preventScroll: true }); }, [hours.length]);
  const nextFree = live.freeDates.find((d) => d > date);
  const strip = Array.from({ length: 7 }, (_, i) => addDays(live.from, i));
  const walk = (n: number) => { const to = addDays(live.from, n) < live.today ? live.today : addDays(live.from, n); setPicked(to); live.show(to); };
  return (
    <div className="calendario" data-status={live.status}>
      <div className="cal-topo">
        <p className="cal-dia" aria-live="polite"><strong>{capital(relativeDay(date, live.today))}</strong>{dayDiff(live.today, date) < 2 && <span> · {dateLong(date)}</span>}</p>
        <p className="cal-status" role="status">{live.status === 'atualizando' ? 'Atualizando horários' : live.status === 'sem-conexao' ? 'Sem conexão. Tentando de novo' : ''}</p>
      </div>
      <div className="cal-faixa">
        <button type="button" className="bt-icone" onClick={() => walk(-7)} disabled={live.from <= live.today} aria-label="Semana anterior">←</button>
        <div className="cal-dias" role="group" aria-label="Escolha o dia">
          {strip.map((d) => { const n = live.slots[d]?.length ?? 0; const free = live.freeDates.includes(d); return (
            <button type="button" key={d} aria-pressed={d === date} data-livre={free || undefined} onClick={() => go(d)}>
              <span>{weekdayShort(d)}</span>{' '}<strong>{dayNumber(d)}</strong>{' '}<span>{monthShort(d)}</span><span className="so-leitor">{n ? `, ${n} ${n === 1 ? 'horário livre' : 'horários livres'}` : free ? ', com horários livres' : ', sem horários disponíveis'}</span><i aria-hidden="true" />
            </button>); })}
        </div>
        <button type="button" className="bt-icone" onClick={() => walk(7)} aria-label="Próxima semana">→</button>
      </div>
      <div className="cal-horas" ref={list} tabIndex={-1} role="group" aria-label={`Horários livres, ${dateLong(date)}`} onFocus={() => { focused.current = true; }} onBlur={(e) => { if (e.relatedTarget) focused.current = false; }}>
        {live.loading && !slots ? <p className="cal-vazio">Consultando a agenda…</p> : hours.length ? hours.map((s) => {
          const label = `${hourLabel(s.hour)}, ${dateLong(s.date)}, 1 hora com Marco`;
          return href ? <a key={s.id} className="hora" href={href(s)} aria-label={label}>{hourLabel(s.hour)}</a>
            : <button key={s.id} type="button" className="hora" aria-pressed={escolhido === s.id} aria-label={label} onClick={() => { setPicked(s.date); onEscolher?.(s); }}>{hourLabel(s.hour)}</button>;
        }) : (
          <div className="cal-vazio">
            <p>{live.status === 'sem-conexao' ? 'Não foi possível consultar a agenda agora.' : 'Não há horários disponíveis nesta data.'}</p>
            {live.next === null && live.status !== 'sem-conexao' && <p>O Marco ainda não abriu novas horas. {contato}</p>}
          </div>)}
      </div>
      <div className="cal-pe">
        {date !== live.today && <button type="button" className="bt-texto" onClick={() => { setPicked(live.today); if (live.from !== live.today) live.show(live.today); }}>Hoje</button>}
        {nextFree && <button type="button" className="bt-texto" onClick={() => go(nextFree)}>Próximo dia livre: {relativeDay(nextFree, live.today)} →</button>}
      </div>
    </div>
  );
}