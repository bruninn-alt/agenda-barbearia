'use client';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Availability, FreeSlot } from '@/domain/agenda';
import type { AgendaItem, DaySummary } from '@/domain/bookings';
import type { Service } from '@/domain/content';
import { Calendario } from '@/components/Calendario';
import { Aviso, Campo, Dialogo, Marca } from '@/components/ui';
import { useAdmin } from '@/hooks/useAdmin';
import type { Day } from '@/hooks/useAdminSchedule';
import { api, ApiError, errorText, newKey } from '@/lib/api';
import { addDays, brl, capital, dateLong, hourLabel, hourRange, isMobile, normalizePhone, phoneLabel, relativeDay, weekStart } from '@/lib/time';

type Data = { today: string; now: string; from: string; to: string; items: AgendaItem[]; summary: DaySummary };
const STATUS = { confirmed: 'Confirmado', completed: 'Concluído', no_show: 'Faltou', cancelled: 'Cancelado' }; const ORIGIN: Record<string, string> = { web: 'pelo site', telefone: 'por telefone', balcao: 'no balcão' };
type Ask = { kind: 'cancelar' | 'fechado' | 'concluir' | 'falta' | 'remarcar'; item: AgendaItem };

export function Agenda({ hoje }: { hoje: string }) {
  const [mode, setMode] = useState<'hoje' | 'semana'>('hoje'); const [date, setDate] = useState(hoje); const [past, setPast] = useState(false);
  const from = mode === 'semana' ? weekStart(date) : date; const to = mode === 'semana' ? addDays(from, 6) : date;
  const { data, error, late, load } = useAdmin<Data>(`agenda?from=${from}&to=${to}${past ? '&historico=1' : ''}`); const cat = useAdmin<{ services: Service[] }>('servicos');
  const [open, setOpen] = useState<string | null>(null); const [ask, setAsk] = useState<Ask | null>(null); const [create, setCreate] = useState(false); const [msg, setMsg] = useState<{ t: 'certo' | 'erro'; m: string } | null>(null); const [busy, setBusy] = useState(false);
  const items = data?.from === from && data.to === to ? data.items : null; const next = useMemo(() => (past ? null : items?.find((i) => !i.started) ?? null), [items, past]); const went = useRef(false);
  // Abre na próxima reserva, uma única vez. Depois a lista não puxa mais a tela.
  useEffect(() => { if (!went.current && next && items!.indexOf(next) > 2) { went.current = true; document.getElementById(`r-${next.id}`)?.scrollIntoView({ block: 'center' }); } }, [next, items]);
  useEffect(() => { const id = new URLSearchParams(location.search).get('reserva'), d = new URLSearchParams(location.search).get('dia'); if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) setDate(d); if (id) setOpen(id); }, []);
  const act = async (path: string, body: object, ok: string) => { setBusy(true); setMsg(null); try { await api(`/api/admin/reservas/${path}`, { method: 'POST', body }); setMsg({ t: 'certo', m: ok }); setAsk(null); } catch (e) { setMsg({ t: 'erro', m: errorText(e) }); if (e instanceof ApiError && e.status === 409) setAsk(null); } setBusy(false); await load(); };
  const step = mode === 'semana' ? 7 : 1; const days = [...new Set(items?.map((i) => i.date) ?? [])]; const s = data?.summary;
  return (
    <>
      <div className="painel-barra"><h1>Agenda</h1><button type="button" className="bt bt-azul" onClick={() => setCreate(true)}>Novo horário</button></div>
      <div className="painel-filtros"><div className="abas"><button type="button" aria-pressed={mode === 'hoje'} onClick={() => { setMode('hoje'); setDate(data?.today ?? hoje); }}>Hoje</button><button type="button" aria-pressed={mode === 'semana'} onClick={() => setMode('semana')}>Semana</button></div>
        <div className="passo"><button type="button" className="bt-icone" aria-label={mode === 'semana' ? 'Semana anterior' : 'Dia anterior'} onClick={() => setDate(addDays(date, -step))}>←</button><p aria-live="polite">{mode === 'semana' ? `${dateLong(from).split(', ')[1]} a ${dateLong(to).split(', ')[1]}` : capital(relativeDay(date, data?.today ?? hoje) === dateLong(date) ? dateLong(date) : `${relativeDay(date, data?.today ?? hoje)}, ${dateLong(date)}`)}</p><button type="button" className="bt-icone" aria-label={mode === 'semana' ? 'Próxima semana' : 'Próximo dia'} onClick={() => setDate(addDays(date, step))}>→</button></div>
        <Marca checked={past} onChange={(e) => setPast(e.target.checked)}>Histórico</Marca></div>
      {mode === 'hoje' && s && <p className="resumo"><span><b className="num">{s.confirmed}</b> {s.confirmed === 1 ? 'confirmado' : 'confirmados'}</span><span><b className="num">{s.completed}</b> {s.completed === 1 ? 'concluído' : 'concluídos'}</span><span>Previsão estimada <b className="num">{brl(s.forecastCents)}</b>{s.estimated > 0 && ` · ${s.estimated} ${s.estimated === 1 ? 'estimado' : 'estimados'} pela média`}{s.withoutValue > 0 && ` · parcial, ${s.withoutValue} sem valor`}</span></p>}
      {late && <p className="cal-status" role="status">Atualizando horários</p>}{msg && <Aviso tipo={msg.t}>{msg.m}</Aviso>}{error && <Aviso tipo="erro">{error}</Aviso>}
      {!items && !error && <p className="nota">Abrindo agenda…</p>}{items && !items.length && <p className="painel-vazio-lista">{past ? 'Nada no histórico deste período.' : 'Nenhuma reserva confirmada neste período.'}</p>}
      {days.map((d) => (
        <section key={d} aria-label={dateLong(d)}>{mode === 'semana' && <h2 className="painel-dia">{capital(dateLong(d))}</h2>}
          <ul className="compromissos">{items!.filter((i) => i.date === d).map((i) => (
            <li key={i.id} id={`r-${i.id}`} data-proximo={i.id === next?.id || undefined}>
              <button type="button" className="compromisso" aria-expanded={open === i.id} onClick={() => setOpen(open === i.id ? null : i.id)}><span className="compromisso-hora num">{hourRange(i.hour)}</span><span className="compromisso-nome">{i.name}{i.id === next?.id && <small className="selo-proximo">Próximo</small>}</span><span className="num">{phoneLabel(i.phone)}</span><span className="compromisso-servico">{past && `${STATUS[i.status]} · `}{i.serviceName ? `${i.serviceName} · ${brl(i.servicePriceCents!)}` : 'A definir'}</span></button>
              {open === i.id && <div className="compromisso-acoes">
                <p className="nota">Código {i.code}, marcado {ORIGIN[i.origin]}.</p>
                {i.status !== 'cancelled' && <label className="escolha">Serviço<select className="entrada-solta" value={i.serviceId ?? ''} disabled={busy} onChange={(e) => act(`${i.id}/servico`, { version: i.version, serviceId: e.target.value || null }, 'Serviço registrado.')}><option value="">A definir</option>{cat.data?.services.filter((x) => x.status === 'active').map((x) => <option key={x.id} value={x.id}>{x.name} · {brl(x.priceCents)}</option>)}{i.serviceId && !cat.data?.services.some((x) => x.id === i.serviceId && x.status === 'active') && <option value={i.serviceId}>{i.serviceName} (registrado)</option>}</select></label>}
                <p className="acoes"><a className="bt bt-linha" href={`tel:${i.phone}`}>Ligar</a>{isMobile(i.phone) && <a className="bt bt-linha" href={`https://wa.me/${i.phone.slice(1)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                  {i.status === 'confirmed' && (i.started ? <><button type="button" className="bt bt-azul" onClick={() => setAsk({ kind: 'concluir', item: i })}>Concluir</button><button type="button" className="bt bt-linha" onClick={() => setAsk({ kind: 'falta', item: i })}>Faltou</button></> : <><button type="button" className="bt bt-linha" onClick={() => setAsk({ kind: 'remarcar', item: i })}>Remarcar</button><button type="button" className="bt bt-linha" onClick={() => setAsk({ kind: 'cancelar', item: i })}>Cancelar e liberar</button><button type="button" className="bt bt-linha" onClick={() => setAsk({ kind: 'fechado', item: i })}>Cancelar e manter fechado</button></>)}
                  {i.status === 'confirmed' && i.started && <button type="button" className="bt bt-linha" onClick={() => setAsk({ kind: 'cancelar', item: i })}>Cancelar</button>}</p></div>}
            </li>))}</ul></section>))}
      <Dialogo aberto={Boolean(ask)} fechar={() => setAsk(null)} largo={ask?.kind === 'remarcar'} titulo={ask ? { cancelar: 'Cancelar este horário?', fechado: 'Cancelar e manter a hora fechada?', concluir: 'Concluir atendimento?', falta: 'Marcar falta?', remarcar: 'Remarcar' }[ask.kind] : ''}>
        {ask && <><p><b>{ask.item.name}</b>, {dateLong(ask.item.date)}, {hourRange(ask.item.hour)}.</p>
          {ask.kind === 'remarcar' ? <Remarcar item={ask.item} busy={busy} confirmar={(x) => act(`${ask.item.id}/remarcar`, { version: ask.item.version, slotId: x.id, slotVersion: x.version }, `Remarcado para ${dateLong(x.date)}, ${hourLabel(x.hour)}.`)} />
            : <><p>{{ cancelar: ask.item.started ? 'O horário já começou, então a vaga não volta para a agenda.' : 'A hora volta para o site na mesma hora, se o dia estiver aberto. Avise o cliente.', fechado: 'O cliente perde a reserva e ninguém consegue marcar essa hora. Avise o cliente.', concluir: 'O atendimento entra no histórico do cliente.', falta: 'A visita sai da previsão do dia.' }[ask.kind]}</p>
              <p className="acoes"><button type="button" className={`bt ${ask.kind === 'concluir' ? 'bt-azul' : 'bt-perigo'}`} disabled={busy} onClick={() => act(`${ask.item.id}/status`, { version: ask.item.version, action: ask.kind === 'fechado' ? 'cancelar' : ask.kind, keepClosed: ask.kind === 'fechado' }, { cancelar: 'Horário cancelado.', fechado: 'Horário cancelado e hora fechada.', concluir: 'Atendimento concluído.', falta: 'Falta registrada.' }[ask.kind as 'cancelar'])}>{{ cancelar: 'Cancelar horário', fechado: 'Cancelar e fechar', concluir: 'Concluir', falta: 'Marcar falta' }[ask.kind]}</button><button type="button" className="bt bt-linha" onClick={() => setAsk(null)}>Voltar</button></p></>}</>}
      </Dialogo>
      <Dialogo aberto={create} fechar={() => setCreate(false)} titulo="Novo horário"><Novo data={mode === 'hoje' ? date : data?.today ?? hoje} pronto={(m) => { setCreate(false); setMsg({ t: 'certo', m }); void load(); }} /></Dialogo>
    </>
  );
}

function Remarcar({ item, busy, confirmar }: { item: AgendaItem; busy: boolean; confirmar: (s: FreeSlot) => void }) {
  const [a, setA] = useState<Availability | null>(null); const [to, setTo] = useState<FreeSlot | null>(null); const [error, setError] = useState('');
  useEffect(() => { api<Availability>('/api/availability?days=7').then(setA, (e) => setError(errorText(e))); }, []);
  if (error) return <Aviso tipo="erro">{error}</Aviso>; if (!a) return <p>Consultando a agenda…</p>;
  return <><Calendario initial={a} escolhido={to?.id} onEscolher={setTo} /><p className="acoes"><button type="button" className="bt bt-azul" disabled={!to || busy} onClick={() => to && confirmar(to)}>{to ? `Trocar para ${dateLong(to.date)}, ${hourLabel(to.hour)}` : 'Escolha a nova hora'}</button></p><p className="nota">{item.name} continua com o horário atual até você confirmar.</p></>;
}

function Novo({ data, pronto }: { data: string; pronto: (m: string) => void }) {
  const [date, setDate] = useState(data); const { data: h } = useAdmin<{ day: Day }>(`horarios?date=${date}`); const [hour, setHour] = useState<number | null>(null); const [phone, setPhone] = useState(''); const [found, setFound] = useState<{ id: string; name: string; origin: string }[]>([]); const [who, setWho] = useState<string | null>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [key] = useState(newKey);
  const slots = h?.day.date === date ? h.day.slots.filter((s) => s.state === 'livre' || s.state === 'fechado') : []; const chosen = slots.find((s) => s.hour === hour); const number = normalizePhone(phone);
  useEffect(() => { setFound([]); setWho(null); if (!number) return; let on = true; api<{ customers: typeof found }>(`/api/admin/telefone?numero=${encodeURIComponent(number)}`).then((r) => { if (on) setFound(r.customers); }).catch(() => undefined); return () => { on = false; }; }, [number]);
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; if (!chosen) { setError('Escolha a hora.'); return; } setBusy(true); setError('');
    try { await api('/api/admin/reservas', { method: 'POST', key, body: { date, hour: chosen.hour, openClosed: chosen.state === 'fechado', name: d.nome, phone, origin: d.origem, customerId: who, reminders: d.lembretes === 'on' } }); pronto(`${d.nome} marcado para ${dateLong(date)}, ${hourLabel(chosen.hour)}.`); } catch (x) { setError(x instanceof ApiError ? Object.values(x.fields)[0] ?? x.message : errorText(x)); setBusy(false); }
  };
  return (
    <form className="form" onSubmit={send}>{error && <Aviso tipo="erro">{error}</Aviso>}
      <Campo label="Dia" type="date" value={date} min={h?.day.today} onChange={(e) => { if (e.target.value) { setDate(e.target.value); setHour(null); } }} />
      {h?.day.date === date && h.day.closed ? <Aviso>Este dia está fechado. Reabra em Horários antes de marcar.</Aviso> : <label className="escolha">Hora<select className="entrada-solta" value={hour ?? ''} onChange={(e) => setHour(e.target.value ? Number(e.target.value) : null)}><option value="">Escolha</option><optgroup label="Livres no site">{slots.filter((s) => s.state === 'livre').map((s) => <option key={s.hour} value={s.hour}>{hourRange(s.hour)}</option>)}</optgroup><optgroup label="Fechadas: abrir e ocupar">{slots.filter((s) => s.state === 'fechado').map((s) => <option key={s.hour} value={s.hour}>{hourRange(s.hour)}</option>)}</optgroup></select></label>}
      <Campo label="Celular ou telefone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required />
      {found.length > 0 && <fieldset className="achados"><legend>Este número já aparece em um cadastro. Confira com a pessoa.</legend>{found.map((c) => <Marca key={c.id} checked={who === c.id} onChange={(e) => setWho(e.target.checked ? c.id : null)}>É {c.name} ({c.origin === 'web' ? 'cadastro do site' : 'ficha manual'})</Marca>)}</fieldset>}
      <Campo key={who ?? 'novo'} label="Nome" name="nome" defaultValue={found.find((c) => c.id === who)?.name ?? ''} readOnly={Boolean(who)} required />
      <label className="escolha">Origem<select className="entrada-solta" name="origem"><option value="telefone">Telefone</option><option value="balcao">Balcão</option></select></label>
      <Marca name="lembretes">A pessoa autorizou agora receber lembretes por WhatsApp</Marca>
      <button className="bt bt-azul" disabled={busy}>{chosen?.state === 'fechado' ? 'Abrir e ocupar a hora' : 'Marcar horário'}</button>
    </form>
  );
}