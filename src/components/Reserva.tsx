'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Availability, FreeSlot } from '@/domain/agenda';
import type { CustomerBooking } from '@/domain/bookings';
import { useBookingIntent } from '@/hooks/useBookingIntent';
import { useLiveAvailability } from '@/hooks/useLiveAvailability';
import { api, ApiError, errorText } from '@/lib/api';
import { capital, dateFull, hourLabel, hourRange, phoneLabel, relativeDay } from '@/lib/time';
import { CadastroForm, EntrarForm } from './Acesso';
import { Atualiza } from './Atualiza';
import { Calendario } from './Calendario';
import { Aviso, Filete, Marca } from './ui';

type Info = { professional: string; address: string; phone: string; mapsUrl: string; consent: string; whatsapp: boolean };
type Props = { initial: Availability; pedido: { slot: FreeSlot; free: boolean } | null; cliente: { name: string; phone: string; reminders: boolean } | null; atual: CustomerBooking | null; remarcar: CustomerBooking | null; info: Info };
type Pending = { slot: FreeSlot; key: string };

/** Até três vagas realmente livres, as mais próximas da hora perdida. */
async function near(lost: FreeSlot): Promise<FreeSlot[]> {
  const a = await api<Availability>(`/api/availability?days=14&from=${lost.date}`); const at = (s: FreeSlot) => Math.abs(new Date(s.startsAt).getTime() - new Date(lost.startsAt).getTime());
  const all = a.days.flatMap((d) => d.slots).filter((s) => s.id !== lost.id); if (a.next && !all.some((s) => s.id === a.next!.id)) all.push(a.next);
  return all.sort((x, y) => at(x) - at(y)).slice(0, 3).sort((x, y) => x.startsAt.localeCompare(y.startsAt));
}

export function Reserva({ initial, pedido, cliente, atual, remarcar, info }: Props) {
  const router = useRouter(); const live = useLiveAvailability(initial); const intent = useBookingIntent();
  const [slot, setSlot] = useState<FreeSlot | null>(pedido?.slot ?? null);
  const [gone, setGone] = useState(pedido ? !pedido.free : false); const [others, setOthers] = useState<FreeSlot[]>([]);
  const [pending, setPending] = useState<Pending | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState<{ code: string; text: string } | null>(null);
  const [remind, setRemind] = useState(false); const [done, setDone] = useState<{ id: string; code: string; slot: FreeSlot; reminders: 'sim' | 'nao' | 'falhou' } | null>(null);
  const [form, setForm] = useState<'entrar' | 'criar'>('criar'); const panel = useRef<HTMLDivElement>(null);
  const day = slot ? live.slots[slot.date] : undefined; const fresh = slot ? day?.find((s) => s.id === slot.id) : undefined;
  // Se a hora sumir enquanto a pessoa revisa, avisa sem apagar nada. Um envio sem resposta fica fora disso: a hora pode ser dela.
  useEffect(() => { if (slot && day && !fresh && !pending && !done && !busy) setGone(true); if (fresh) setGone(false); }, [slot, day, fresh, pending, done, busy]);
  useEffect(() => { if (!gone || !slot) return; let on = true; near(slot).then((l) => { if (on) setOthers(l); }).catch(() => undefined); return () => { on = false; }; }, [gone, slot, live.version]);

  // Depois que o comprovante já está na tela: por quadro de animação, o foco às vezes chegava antes dele.
  useEffect(() => { if (done) { window.scrollTo({ top: 0 }); document.getElementById('confirmado')?.focus(); } }, [done]);

  const choose = (s: FreeSlot) => {
    setSlot(s); setGone(false); setError(null); setPending(null);
    history.replaceState(null, '', `/reservar?${remarcar ? `remarcar=${remarcar.id}&` : ''}hora=${s.id}`);
    requestAnimationFrame(() => { const p = panel.current; if (!p) return; p.focus({ preventScroll: true }); if (window.innerWidth < 960) p.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
  };
  const soon = useMemo(() => (slot ? new Date(slot.startsAt).getTime() - new Date(live.now).getTime() < 120 * 60_000 : false), [slot, live.now]);

  const confirm = async () => {
    if (!slot || busy) return; setBusy(true); setError(null);
    const use = pending ?? { slot: fresh ?? slot, key: intent.keyFor(`${remarcar ? `remarcar:${remarcar.id}:${remarcar.version}` : 'reservar'}:${slot.id}:${(fresh ?? slot).version}`) };
    setPending(use);
    try {
      const r = remarcar ? await api<{ booking: { id: string; code: string } }>(`/api/me/bookings/${remarcar.id}/reschedule`, { method: 'POST', key: use.key, body: { version: remarcar.version, slotId: use.slot.id, slotVersion: use.slot.version } })
        : await api<{ booking: { id: string; code: string } }>('/api/bookings', { method: 'POST', key: use.key, body: { slotId: use.slot.id, version: use.slot.version } });
      // A reserva já está gravada. Falhar no lembrete não a desfaz.
      let reminders: 'sim' | 'nao' | 'falhou' = cliente?.reminders ? 'sim' : 'nao';
      if (remind) reminders = await api('/api/me/reminders', { method: 'PUT', body: { enabled: true, origin: 'reserva' } }).then(() => 'sim' as const, () => 'falhou' as const);
      intent.clear(); setDone({ ...r.booking, slot: use.slot, reminders }); setPending(null); history.replaceState(null, '', '/reservar');
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'erro';
      const unsure = e instanceof ApiError && (e.status === 0 || e.status >= 500);
      if (!unsure) { setPending(null); intent.clear(); }
      if (code === 'hora_ocupada' || code === 'hora_fechada' || code === 'hora_passada') { setGone(true); void live.refresh(); } else setError({ code, text: errorText(e) });
      if (code === 'entre_primeiro' || code === 'ja_tem_reserva') router.refresh();
    } finally { setBusy(false); }
  };

  if (done) return (
    <section className="comprovante" aria-labelledby="confirmado">
      <Traco /><p className="olho">{remarcar ? 'Horário alterado' : 'Reserva confirmada'}</p>
      <h1 id="confirmado" tabIndex={-1}>Seu horário com o {info.professional} está confirmado</h1>
      <p className="comprovante-hora"><strong>{hourRange(done.slot.hour)}</strong><span>{capital(dateFull(done.slot.date))}</span></p>
      <Filete />
      <dl className="ficha"><div><dt>Código</dt><dd className="codigo">{done.code}</dd></div><div><dt>Onde</dt><dd>{info.address}</dd></div><div><dt>Serviço</dt><dd>Você escolhe o serviço na barbearia. Pagamento no local.</dd></div></dl>
      <p className="acoes"><a className="bt bt-azul" href={`/api/me/bookings/${done.id}/ics`}>Adicionar ao calendário</a><a className="bt bt-linha" href={info.mapsUrl} target="_blank" rel="noopener noreferrer">Como chegar</a><Link className="bt bt-linha" href="/minha-conta">Ver em Minha conta</Link></p>
      <p className="nota">{done.reminders === 'sim' ? (info.whatsapp ? 'Lembretes pelo WhatsApp ativados. ' : 'Lembretes autorizados. O envio pelo WhatsApp ainda está em ativação. ') : done.reminders === 'falhou' ? 'Não deu para ativar os lembretes agora, mas o horário está garantido. ' : ''}<Link href="/minha-conta#lembretes">Gerir lembretes</Link></p>
    </section>
  );
  if (atual && !remarcar) return (
    <section className="ja-tem"><h1>Você já tem um horário marcado</h1><p className="comprovante-hora"><strong>{hourRange(atual.hour)}</strong><span>{capital(dateFull(atual.date))}</span></p><Filete />
      <p>Cada cliente mantém uma reserva futura por vez.</p>
      <p className="acoes"><Link className="bt bt-azul" href="/minha-conta">Ver meu horário</Link>{atual.canChange ? <Link className="bt bt-linha" href={`/reservar?remarcar=${atual.id}`} prefetch={false}>Remarcar</Link> : <a className="bt bt-linha" href={`tel:${info.phone}`}>Falar com a barbearia</a>}</p>
      {!atual.canChange && <p className="nota">Faltam menos de 2 horas. Alterações agora são feitas com o {info.professional}.</p>}</section>
  );

  return (
    <div className="reserva">
      <Atualiza />
      <section className="reserva-agenda" aria-labelledby="titulo-agenda">
        <h1 id="titulo-agenda">{remarcar ? 'Escolha o novo horário' : 'Escolha o dia e a hora'}</h1>
        {remarcar && <Aviso>Seu horário atual, {relativeDay(remarcar.date, live.today)} às {hourLabel(remarcar.hour)}, continua reservado até você confirmar a troca.</Aviso>}
        <Calendario initial={initial} dia={pedido?.slot.date} escolhido={slot?.id} onEscolher={choose} contato={<a href={`tel:${info.phone}`}>Ligar para a barbearia</a>} />
      </section>
      <section className="reserva-painel" ref={panel} tabIndex={-1} aria-live="off" aria-label="Seu horário">
        {!slot ? <div className="painel-vazio"><p className="olho">Seu horário</p><p>Toque em uma hora para continuar. Nada é reservado até você confirmar.</p><Filete /></div> : (
          <>
            <p className="olho">{cliente ? 'Confira e confirme' : 'Quase lá'}</p>
            <h2 className={`painel-hora${gone ? ' perdida' : ''}`}><strong>{hourRange(slot.hour)}</strong><span>1 hora com {info.professional}</span></h2>
            <p className="painel-data">{capital(dateFull(slot.date))}</p><Filete />
            {gone && (
              <div className="perdeu" role="alert"><p><strong>Esse horário acabou de sair.</strong> {others.length ? 'Estes estão livres agora:' : 'Escolha outro dia na agenda.'}</p>
                {others.length > 0 && <div className="cal-horas">{others.map((s) => <button key={s.id} type="button" className="hora hora-longa" onClick={() => choose(s)}>{hourLabel(s.hour)}<small>{relativeDay(s.date, live.today)}</small></button>)}</div>}</div>)}
            {!cliente ? (
              <div className="painel-acesso">
                <div className="abas" role="group" aria-label="Identificação"><button type="button" aria-pressed={form === 'criar'} onClick={() => setForm('criar')}>Criar conta</button><button type="button" aria-pressed={form === 'entrar'} onClick={() => setForm('entrar')}>Já tenho conta</button></div>
                {form === 'entrar' ? <EntrarForm onDone={() => { void live.refresh(); router.refresh(); }} criar={() => setForm('criar')} /> : <CadastroForm onDone={() => { void live.refresh(); router.refresh(); }} entrar={() => setForm('entrar')} />}
              </div>
            ) : (
              <>
                <dl className="ficha">
                  <div><dt>Titular</dt><dd>{cliente.name}<br />{phoneLabel(cliente.phone)}</dd></div>
                  <div><dt>Profissional</dt><dd>{info.professional}</dd></div>
                  <div><dt>Onde</dt><dd>{info.address}</dd></div>
                </dl>
                <p className="destaque">Você escolhe o serviço na barbearia. Pagamento no local.</p>
                {soon ? <Aviso>Faltam menos de 2 horas para este horário. Depois de confirmar, só o {info.professional} pode alterar ou cancelar: {phoneLabel(info.phone)}.</Aviso> : <p className="nota">Dá para remarcar ou cancelar sozinho até 2 horas antes do início.</p>}
                {!cliente.reminders && <Marca checked={remind} onChange={(e) => setRemind(e.target.checked)}>{info.consent}{!info.whatsapp && <small> O envio ainda está em ativação.</small>}</Marca>}
                {error && <Aviso tipo="erro">{error.text}{pending && ' A resposta não chegou. Verifique de novo: isso não cria uma segunda reserva.'}{error.code === 'fale_com_a_barbearia' && <> <a href={`tel:${info.phone}`}>{phoneLabel(info.phone)}</a></>}</Aviso>}
                <button type="button" className="bt bt-azul bt-cheio" onClick={confirm} disabled={busy || (gone && !pending)}>{busy ? 'Confirmando…' : pending ? 'Verificar minha reserva' : remarcar ? 'Confirmar troca' : 'Confirmar horário'}</button>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}

/** Traço da assinatura desenhado em 250 ms, só depois da resposta do servidor. */
function Traco() {
  return <svg className="traco" viewBox="0 0 120 40" width="120" height="40" aria-hidden="true"><path className="t1" pathLength="1" d="M4 34 L22 6" /><path className="t2" pathLength="1" d="M20 34 L38 6" /><path className="t3" pathLength="1" d="M36 34 L54 6" /><path className="t4" pathLength="1" d="M66 21 L80 33 L114 6" /></svg>;
}