'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { CopyPlan } from '@/domain/agenda';
import { Aviso, Campo, Dialogo } from '@/components/ui';
import { useAdminSchedule } from '@/hooks/useAdminSchedule';
import { api, ApiError, errorText } from '@/lib/api';
import type { PageContent } from '@/lib/content';
import { addDays, capital, dateLong, dayNumber, hourLabel, hourRange, monthShort, weekday, weekdayShort, weekStart } from '@/lib/time';

const LABEL = { fechado: 'Fechado', livre: 'Livre', reservado: 'Reservado', passado: 'Passado', pausado: 'Dia fechado' }; const ICON = { fechado: '○', livre: '●', reservado: '■', passado: '–', pausado: '◌' };
const list = (h: number[]) => h.map(hourLabel).join(', ');
type Reopen = { dayVersion: number; reopen: number[]; keptClosed: number[]; booked: { hour: number; name: string }[] };

export function Horarios({ hoje, expediente }: { hoje: string; expediente: PageContent['hours'] }) {
  const [date, setDate] = useState(hoje); const [start, setStart] = useState(hoje); const [all, setAll] = useState(false); const [ask, setAsk] = useState<null | 'fechar' | 'reabrir' | 'copiar'>(null); const [pre, setPre] = useState<Reopen | null>(null); const [msg, setMsg] = useState<{ t: 'certo' | 'erro'; m: string } | null>(null); const [busy, setBusy] = useState(false);
  const { day, week, saving, toggle, load, late, error } = useAdminSchedule(date, start);
  const shop = expediente.find((h) => h.day === weekday(date))!; const inside = (h: number) => Boolean(shop.open && h >= Number(shop.open.slice(0, 2)) && h < Math.ceil(Number(shop.close!.slice(0, 2)) + Number(shop.close!.slice(3)) / 60));
  const slots = day?.slots.filter((s) => all || (s.hour >= 7 && s.hour <= 21) || s.enabled || s.booking) ?? []; const booked = day?.slots.filter((s) => s.booking) ?? [];
  const set = async (closed: boolean, version: number) => { setBusy(true); try { const r = await api<{ bookings: unknown[] }>('/api/admin/horarios/dia', { method: 'POST', body: { date, closed, dayVersion: version } }); setMsg({ t: 'certo', m: closed ? `Dia fechado.${r.bookings.length ? ` ${r.bookings.length} compromisso(s) continuam marcados: resolva cada um na Agenda.` : ''}` : 'Dia reaberto.' }); setAsk(null); } catch (e) { setMsg({ t: 'erro', m: errorText(e) }); setAsk(null); } setBusy(false); await load(); };
  const reopen = async () => { try { setPre(await api<Reopen>(`/api/admin/horarios/reabrir?date=${date}`)); setAsk('reabrir'); } catch (e) { setMsg({ t: 'erro', m: errorText(e) }); } };
  return (
    <>
      <div className="painel-barra"><h1>Horários</h1><button type="button" className="bt bt-linha" onClick={() => setAsk('copiar')}>Copiar horários</button></div>
      <div className="dias-faixa" role="group" aria-label="Escolha o dia"><button type="button" className="bt-icone" aria-label="Voltar duas semanas" disabled={start <= hoje} onClick={() => setStart(addDays(start, -14) < hoje ? hoje : addDays(start, -14))}>←</button>
        <div>{week.map((d) => <button key={d.date} type="button" aria-pressed={d.date === date} onClick={() => { setDate(d.date); setMsg(null); }}><span>{weekdayShort(d.date)}</span>{' '}<b className="num">{dayNumber(d.date)}</b>{' '}<span>{monthShort(d.date)}</span><small aria-hidden="true">{d.closed ? 'fechado' : d.open || d.booked ? `${d.open} · ${d.booked}` : '–'}</small><span className="so-leitor">{d.closed ? ', dia fechado' : `, ${d.open} livres, ${d.booked} reservados`}</span></button>)}</div>
        <button type="button" className="bt-icone" aria-label="Avançar duas semanas" onClick={() => setStart(addDays(start, 14))}>→</button></div>
      <p className="nota">Em cada dia: horas livres · reservas.</p>
      <div className="painel-barra"><h2>{capital(dateLong(date))}</h2>{day && date >= day.today && (day.closed ? <button type="button" className="bt bt-azul" onClick={reopen}>Reabrir dia</button> : <button type="button" className="bt bt-linha" onClick={() => setAsk('fechar')}>Fechar dia</button>)}</div>
      {late && <p className="cal-status" role="status">Atualizando horários</p>}{(msg || error) && <Aviso tipo={error ? 'erro' : msg!.t}>{error || msg!.m}</Aviso>}
      {day?.closed && <Aviso>Este dia está fechado. Nenhuma hora aparece no site.</Aviso>}
      {day && <p className="nota">Toque para publicar ou retirar uma hora. {shop.open ? 'As horas com filete ficam dentro do expediente, mas só entram no site quando você abre.' : 'A loja costuma fechar neste dia.'}</p>}
      {!day && !error && <p className="nota">Abrindo horários…</p>}
      <div className="grade-horas">{slots.map((s) => {
        const body = <><span className="num">{hourLabel(s.hour)}</span><small><i aria-hidden="true">{ICON[s.state]}</i> {s.booking ? s.booking.name : LABEL[s.state]}</small></>; const cls = { className: 'vaga', 'data-estado': s.state, 'data-expediente': inside(s.hour) || undefined };
        return s.booking ? <Link key={s.hour} {...cls} href={`/admin?dia=${date}&reserva=${s.booking.id}`} aria-label={`${hourRange(s.hour)}, reservado para ${s.booking.name}. Abrir na Agenda`}>{body}</Link>
          : <button key={s.hour} type="button" {...cls} role="switch" aria-checked={s.state === 'livre'} aria-busy={saving.has(s.hour)} disabled={s.state === 'passado' || day!.closed} aria-label={`${hourRange(s.hour)}, ${LABEL[s.state]}${inside(s.hour) ? '' : ', fora do expediente'}`} onClick={() => toggle(s.hour)}>{body}</button>; })}</div>
      <button type="button" className="bt-texto" onClick={() => setAll(!all)}>{all ? 'Mostrar só o dia' : 'Mostrar madrugada e noite'}</button>
      <Dialogo aberto={ask === 'fechar'} fechar={() => setAsk(null)} titulo="Fechar este dia?"><p>As horas livres saem do site agora e ninguém marca nada novo em {dateLong(date)}.</p>{booked.length > 0 && <><p><b>Estes compromissos continuam marcados.</b> Resolva cada um na Agenda:</p><ul className="lista-simples">{booked.map((s) => <li key={s.hour}>{hourRange(s.hour)}, {s.booking!.name}</li>)}</ul></>}<p className="acoes"><button type="button" className="bt bt-perigo" disabled={busy} onClick={() => set(true, day!.dayVersion)}>Fechar dia</button><button type="button" className="bt bt-linha" onClick={() => setAsk(null)}>Voltar</button></p></Dialogo>
      <Dialogo aberto={ask === 'reabrir'} fechar={() => setAsk(null)} titulo="Reabrir este dia?">{pre && <><p>{pre.reopen.length ? <>Voltam a ficar livres no site: <b>{list(pre.reopen)}</b>.</> : 'Nenhuma hora volta a ficar livre.'}</p>{pre.keptClosed.length > 0 && <p>Continuam fechadas por você: {list(pre.keptClosed)}.</p>}{pre.booked.length > 0 && <p>Reservas mantidas: {pre.booked.map((b) => `${hourLabel(b.hour)} ${b.name}`).join(', ')}.</p>}<p className="acoes"><button type="button" className="bt bt-azul" disabled={busy} onClick={() => set(false, pre.dayVersion)}>Reabrir dia</button><button type="button" className="bt bt-linha" onClick={() => setAsk(null)}>Voltar</button></p></>}</Dialogo>
      <Dialogo aberto={ask === 'copiar'} fechar={() => setAsk(null)} titulo="Copiar horários" largo><Copiar date={date} pronto={(m) => { setAsk(null); setMsg({ t: 'certo', m }); void load(); }} /></Dialogo>
    </>
  );
}

function Copiar({ date, pronto }: { date: string; pronto: (m: string) => void }) {
  const [mode, setMode] = useState<'dia' | 'semana'>('semana'); const [source, setSource] = useState(date); const [target, setTarget] = useState(addDays(date, 7)); const [plan, setPlan] = useState<CopyPlan | null>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const change = (f: () => void) => { f(); setPlan(null); setError(''); };
  const preview = async () => { setBusy(true); try { setPlan(await api<CopyPlan>('/api/admin/horarios/copia/previa', { method: 'POST', body: { mode, source, target } })); } catch (e) { setError(errorText(e)); } setBusy(false); };
  const apply = async () => { if (!plan) return; setBusy(true); setError(''); try { const r = await api<{ opened: number }>('/api/admin/horarios/copia', { method: 'POST', body: { mode, source, target, fingerprint: plan.fingerprint } }); pronto(`${r.opened} ${r.opened === 1 ? 'hora aberta' : 'horas abertas'}. Nenhum cliente foi copiado.`); } catch (e) { setError(errorText(e)); if (e instanceof ApiError && e.code === 'previa_antiga') await preview(); } setBusy(false); };
  const span = (d: string) => (mode === 'semana' ? `${capital(dateLong(weekStart(d)))} a ${dateLong(addDays(weekStart(d), 6))}` : capital(dateLong(d)));
  return (
    <div className="form"><div className="abas"><button type="button" aria-pressed={mode === 'semana'} onClick={() => change(() => setMode('semana'))}>Semana</button><button type="button" aria-pressed={mode === 'dia'} onClick={() => change(() => setMode('dia'))}>Dia</button></div>
      <div className="lado"><Campo label="De" type="date" value={source} onChange={(e) => e.target.value && change(() => setSource(e.target.value))} hint={span(source)} /><Campo label="Para" type="date" value={target} onChange={(e) => e.target.value && change(() => setTarget(e.target.value))} hint={span(target)} /></div>
      <p className="nota">Copia só as horas que você abriu. Clientes e reservas não vão junto. O que já existe no destino fica como está. A cópia vale uma vez, não se repete sozinha.</p>
      {error && <Aviso tipo="erro">{error}</Aviso>}
      {plan && <div className="previa-copia"><p><b>{plan.total} {plan.total === 1 ? 'hora será aberta' : 'horas serão abertas'}.</b></p><ul className="lista-simples">{plan.items.map((i) => <li key={i.target}><b>{capital(dateLong(i.target))}</b>: {i.skipped === 'origem_fechada' ? 'pulado, a origem está fechada' : i.skipped === 'destino_fechado' ? 'pulado, o destino está fechado' : <>{i.open.length ? `abre ${list(i.open)}` : 'nada a abrir'}{i.booked.length > 0 && `; já reservado ${list(i.booked)}`}{i.keptClosed.length > 0 && `; fechado por você ${list(i.keptClosed)}`}{i.alreadyOpen.length > 0 && `; já aberto ${list(i.alreadyOpen)}`}{i.past.length > 0 && `; já passou ${list(i.past)}`}</>}</li>)}</ul></div>}
      <p className="acoes">{plan ? <button type="button" className="bt bt-azul" disabled={busy || !plan.total} onClick={apply}>Abrir {plan.total} {plan.total === 1 ? 'hora' : 'horas'}</button> : <button type="button" className="bt bt-azul" disabled={busy} onClick={preview}>Ver prévia</button>}</p></div>
  );
}