'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { CustomerBooking } from '@/domain/bookings';
import { useBookingIntent } from '@/hooks/useBookingIntent';
import { api, ApiError, errorText } from '@/lib/api';
import { openLive } from '@/lib/live';
import { capital, dateFull, dateLong, hourRange, phoneLabel } from '@/lib/time';
import type { Profile } from '@/server/accounts';
import { Aviso, Campo, Dialogo, Filete } from './ui';

type List = { upcoming: CustomerBooking | null; history: CustomerBooking[]; page: number; more: boolean };
type Props = { bookings: List; profile: Profile; info: { professional: string; phone: string; mapsUrl: string; address: string; whatsapp: boolean; consent: string } };
const STATUS = { confirmed: 'Aguardando baixa', completed: 'Concluído', no_show: 'Não compareceu', cancelled: 'Cancelado' };

export function Conta({ bookings, profile, info }: Props) {
  const router = useRouter(); const intent = useBookingIntent();
  const [list, setList] = useState(bookings); const [me, setMe] = useState(profile); const [msg, setMsg] = useState<{ t: 'certo' | 'erro'; m: string } | null>(null); const [ask, setAsk] = useState<null | 'cancelar' | 'telefone' | 'email' | 'senha' | 'nome'>(null); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { const n = await api<List>('/api/me/bookings'); setList((o) => (o.page > 1 ? { ...o, upcoming: n.upcoming } : n)); } catch (e) { if (e instanceof ApiError && e.status === 401) router.replace('/entrar'); } }, [router]);
  useEffect(() => openLive('/api/events', { event: (e) => { if (e.type === 'agenda' || e.type === 'resync') void load(); }, state: () => undefined, refresh: () => void load() }), [load]);
  const up = list.upcoming;
  const cancel = async () => {
    if (!up || busy) return; setBusy(true);
    try { await api(`/api/me/bookings/${up.id}/cancel`, { method: 'POST', key: intent.keyFor(`cancelar:${up.id}:${up.version}`), body: { version: up.version } }); intent.clear(); setMsg({ t: 'certo', m: 'Horário cancelado. A vaga voltou para a agenda.' }); } catch (e) { setMsg({ t: 'erro', m: errorText(e) }); }
    setAsk(null); setBusy(false); await load();
  };
  const reminders = async () => { setBusy(true); try { const r = await api<{ enabled: boolean }>('/api/me/reminders', { method: 'PUT', body: { enabled: !me.reminders, origin: 'conta' } }); setMe({ ...me, reminders: r.enabled }); setMsg({ t: 'certo', m: r.enabled ? 'Lembretes ativados.' : 'Lembretes desativados. Nenhum aviso futuro será enviado.' }); } catch (e) { setMsg({ t: 'erro', m: errorText(e) }); } setBusy(false); };
  const more = async () => { const n = await api<List>(`/api/me/bookings?page=${list.page + 1}`).catch(() => null); if (n) setList({ ...n, history: [...list.history, ...n.history] }); };
  const leave = async (all: boolean) => { await api(`/api/auth/${all ? 'logout-all' : 'logout'}`, { method: 'POST', body: {} }).catch(() => undefined); window.location.assign('/'); };
  const saved = (p: Profile, m: string) => { setMe(p); setMsg({ t: 'certo', m }); setAsk(null); };
  return (
    <div className="conta">
      <header className="conta-topo"><p className="olho">Minha conta</p><h1>Olá, {me.name.split(' ')[0]}</h1></header>
      {msg && <Aviso tipo={msg.t}>{msg.m}</Aviso>}
      <section className="proximo" aria-labelledby="t-prox">
        <h2 id="t-prox">Próximo horário</h2>
        {up ? (<>
          <p className="comprovante-hora"><strong>{hourRange(up.hour)}</strong><span>{capital(dateFull(up.date))}</span></p><Filete />
          <dl className="ficha"><div><dt>Com</dt><dd>{info.professional}</dd></div><div><dt>Onde</dt><dd>{info.address}</dd></div><div><dt>Código</dt><dd className="codigo">{up.code}</dd></div></dl>
          <p className="acoes">{up.canChange && <><Link className="bt bt-azul" href={`/reservar?remarcar=${up.id}`} prefetch={false}>Remarcar</Link><button type="button" className="bt bt-linha" onClick={() => setAsk('cancelar')}>Cancelar horário</button></>}<a className="bt bt-linha" href={`/api/me/bookings/${up.id}/ics`}>Adicionar ao calendário</a><a className="bt bt-linha" href={info.mapsUrl} target="_blank" rel="noopener noreferrer">Como chegar</a></p>
          <p className="nota">{up.canChange ? 'Você pode remarcar ou cancelar até 2 horas antes do início.' : <>Faltam menos de 2 horas. Para alterar, fale com o {info.professional}: <a href={`tel:${info.phone}`}>{phoneLabel(info.phone)}</a>.</>}</p></>)
          : <><p>Você não tem horário marcado.</p><p className="acoes"><Link className="bt bt-azul" href="/reservar">Reservar horário</Link></p></>}
      </section>
      <section id="lembretes" aria-labelledby="t-lemb"><h2 id="t-lemb">Lembretes</h2>
        <div className="linha-acao"><div><p><strong>{me.reminders ? 'Ativados' : 'Desativados'}</strong> · WhatsApp {phoneLabel(me.phone)}</p><p className="nota">{info.consent}{!info.whatsapp && ' O envio pelo WhatsApp ainda está em ativação.'}</p></div><button type="button" className="bt bt-linha" onClick={reminders} disabled={busy} aria-pressed={me.reminders}>{me.reminders ? 'Desativar' : 'Ativar'}</button></div></section>
      <section aria-labelledby="t-hist"><h2 id="t-hist">Histórico</h2>
        {list.history.length ? <ul className="historico">{list.history.map((b) => <li key={b.id} data-status={b.status}><span className="num">{capital(dateLong(b.date))}</span><span className="num">{hourRange(b.hour)}</span><span className="selo">{STATUS[b.status]}</span></li>)}</ul> : <p className="nota">Suas visitas aparecem aqui.</p>}
        {list.more && <button type="button" className="bt bt-linha" onClick={more}>Ver mais</button>}</section>
      <section aria-labelledby="t-dados"><h2 id="t-dados">Seus dados</h2>
        <dl className="ficha ficha-editar">
          <div><dt>Nome</dt><dd><span>{me.name}</span><button type="button" className="bt-texto" onClick={() => setAsk('nome')}>Alterar<span className="so-leitor"> nome</span></button></dd></div>
          <div><dt>Usuário</dt><dd>{me.username}</dd></div>
          <div><dt>Celular</dt><dd><span>{phoneLabel(me.phone)}</span><button type="button" className="bt-texto" onClick={() => setAsk('telefone')}>Alterar<span className="so-leitor"> celular</span></button></dd></div>
          <div><dt>E-mail</dt><dd><span>{me.email}<br /><small>{me.emailVerified ? 'Confirmado' : 'Ainda não confirmado. Sem isso, não dá para recuperar a senha.'}</small></span><button type="button" className="bt-texto" onClick={() => setAsk('email')}>Alterar<span className="so-leitor"> e-mail</span></button></dd></div>
          <div><dt>Senha</dt><dd><span>••••••••</span><button type="button" className="bt-texto" onClick={() => setAsk('senha')}>Alterar<span className="so-leitor"> senha</span></button></dd></div>
        </dl>
        {!me.emailVerified && <button type="button" className="bt bt-linha" onClick={async () => { try { await api('/api/auth/resend-verification', { method: 'POST', body: {} }); setMsg({ t: 'certo', m: 'Enviamos um novo link de confirmação.' }); } catch (e) { setMsg({ t: 'erro', m: errorText(e) }); } }}>Reenviar confirmação de e-mail</button>}
        <p className="acoes"><button type="button" className="bt bt-linha" onClick={() => leave(false)}>Sair</button><button type="button" className="bt bt-linha" onClick={() => leave(true)}>Sair de todos os aparelhos</button></p></section>
      <Dialogo aberto={ask === 'cancelar' && Boolean(up)} fechar={() => setAsk(null)} titulo="Cancelar este horário?">
        {up && <><p>{capital(dateLong(up.date))}, {hourRange(up.hour)}. A vaga volta para a agenda e outra pessoa pode reservar.</p><p className="acoes"><button type="button" className="bt bt-perigo" onClick={cancel} disabled={busy}>Cancelar horário</button><button type="button" className="bt bt-linha" onClick={() => setAsk(null)}>Manter</button></p></>}
      </Dialogo>
      <Dialogo aberto={ask === 'nome' || ask === 'telefone' || ask === 'email' || ask === 'senha'} fechar={() => setAsk(null)} titulo={ask === 'nome' ? 'Alterar nome' : ask === 'telefone' ? 'Alterar celular' : ask === 'email' ? 'Alterar e-mail' : 'Alterar senha'}>
        {ask && ask !== 'cancelar' && <Alterar campo={ask} me={me} onSaved={saved} />}
      </Dialogo>
    </div>
  );
}
function Alterar({ campo, me, onSaved }: { campo: 'nome' | 'telefone' | 'email' | 'senha'; me: Profile; onSaved: (p: Profile, m: string) => void }) {
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; setError('');
    if (campo === 'senha' && d.nova !== d.repetir) { setError('As senhas são diferentes.'); return; } delete d.repetir;
    setBusy(true);
    try { const p = await api<Profile>('/api/me', { method: 'PATCH', body: { campo, ...d } }); onSaved(p, campo === 'telefone' && me.reminders && !p.reminders ? 'Celular alterado. A autorização de lembretes valia para o número antigo: ative de novo se quiser.' : campo === 'email' ? 'E-mail alterado. Confirme pelo link que enviamos.' : campo === 'senha' ? 'Senha alterada. Os outros aparelhos foram desconectados.' : 'Dados salvos.'); } catch (x) { setError(x instanceof ApiError ? Object.values(x.fields)[0] ?? x.message : errorText(x)); setBusy(false); }
  };
  return (
    <form className="form" onSubmit={send} noValidate>{error && <Aviso tipo="erro">{error}</Aviso>}
      {campo === 'nome' && <Campo label="Nome" name="nome" defaultValue={me.name} autoComplete="name" autoFocus />}
      {campo === 'telefone' && <Campo label="Novo celular" name="telefone" type="tel" autoComplete="tel-national" autoFocus />}
      {campo === 'email' && <Campo label="Novo e-mail" name="email" type="email" autoComplete="email" autoFocus />}
      {campo === 'senha' && <><Campo label="Nova senha" name="nova" type="password" autoComplete="new-password" hint="Pelo menos 15 caracteres." autoFocus /><Campo label="Repita a nova senha" name="repetir" type="password" autoComplete="new-password" /></>}
      {campo !== 'nome' && <Campo label="Senha atual" name="senhaAtual" type="password" autoComplete="current-password" />}
      <button className="bt bt-azul" disabled={busy}>Salvar</button></form>
  );
}
