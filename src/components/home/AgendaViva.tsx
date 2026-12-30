'use client';
import Link from 'next/link';
import { useRef } from 'react';
import type { Availability } from '@/domain/agenda';
import { Atualiza } from '@/components/Atualiza';
import { Calendario } from '@/components/Calendario';
import { useLiveAvailability } from '@/hooks/useLiveAvailability';
import { useMotionPreferences } from '@/hooks/useMotionPreferences';
import { useSectionProgress } from '@/hooks/useSectionProgress';
import { hourLabel, relativeDay } from '@/lib/time';

export function AgendaViva({ initial, phone }: { initial: Availability; phone: string }) {
  const ref = useRef<HTMLElement>(null); const { animated } = useMotionPreferences(); useSectionProgress(ref, animated);
  return (
    <section id="agenda" className="agenda" ref={ref} aria-labelledby="t-agenda"><Atualiza />
      <div className="grade">
        <div className="agenda-texto"><h2 id="t-agenda">Horas <b>livres</b></h2><p>O Marco abre cada hora à mão. O que aparece aqui está livre agora, com uma hora inteira para você.</p><p><Link href="/reservar" className="bt-texto">Abrir a agenda completa →</Link></p></div>
        <Calendario initial={initial} href={(s) => `/reservar?hora=${s.id}`} contato={<a href={`tel:${phone}`}>Ligar para a barbearia</a>} />
      </div>
      { }
      <div className="objetos" aria-hidden="true">{['relogio', 'pomada', 'frasco'].map((k) => <img key={k} className={`objeto objeto-${k}`} src={`/cena/ferramentas/${k}.webp?v=1`} alt="" width={900} height={900} loading="lazy" decoding="async" />)}</div>
      { }
    </section>
  );
}
/** Atalho da primeira dobra. Atualiza o texto sem trocar o elemento, então o foco fica onde está. */
export function ProximaHora({ initial }: { initial: Availability }) {
  const live = useLiveAvailability(initial); const n = live.next;
  return <Link className="proxima" href={n ? `/reservar?hora=${n.id}` : '/reservar'} prefetch={false}>{n ? <>Próximo horário livre: <strong>{relativeDay(n.date, live.today)}, {hourLabel(n.hour)}</strong></> : 'Ver a agenda'}</Link>;
}