'use client';
import { useEffect, useState } from 'react';
import type { customerDetail, listCustomers } from '@/domain/customers';
import { Aviso, Campo, Dialogo } from '@/components/ui';
import { useAdmin } from '@/hooks/useAdmin';
import { api, errorText } from '@/lib/api';
import { brl, dateShort, hourLabel, phoneLabel } from '@/lib/time';

type List = Awaited<ReturnType<typeof listCustomers>>; type Detail = Awaited<ReturnType<typeof customerDetail>>;
const STATUS = { confirmed: 'Confirmado', completed: 'Concluído', no_show: 'Faltou', cancelled: 'Cancelado' };

export function Clientes() {
  const [text, setText] = useState(''); const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(1); }, 250); return () => clearTimeout(t); }, [text]);
  const { data, error, load } = useAdmin<List>(`clientes?q=${encodeURIComponent(q)}&page=${page}`);
  return (
    <>
      <div className="painel-barra"><h1>Clientes</h1>{data && <p className="nota" role="status">{data.total} {data.total === 1 ? 'cadastro' : 'cadastros'}</p>}</div>
      <Campo label="Buscar por nome" type="search" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
      {error && <Aviso tipo="erro">{error}</Aviso>}
      <ul className="clientes">{data?.customers.map((c) => <li key={c.id}><button type="button" onClick={() => setOpen(c.id)}><b>{c.name}</b><span className="num">{phoneLabel(c.phone)}</span><span>{c.email ?? 'sem e-mail'}</span><span>{c.visits} {c.visits === 1 ? 'visita' : 'visitas'}{c.lastVisit && `, última em ${dateShort(c.lastVisit)}`}</span><small>{c.origin === 'web' ? 'Cadastro do site' : 'Ficha manual, sem conta'}</small></button></li>)}</ul>
      {data && !data.customers.length && <p className="painel-vazio-lista">{q ? 'Nenhum nome parecido.' : 'Os clientes aparecem aqui depois do primeiro cadastro ou reserva.'}</p>}
      {data && data.pages > 1 && <nav className="passo" aria-label="Páginas"><button type="button" className="bt-icone" aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage(page - 1)}>←</button><p>Página {data.page} de {data.pages}</p><button type="button" className="bt-icone" aria-label="Próxima página" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>→</button></nav>}
      <Dialogo aberto={open !== null} fechar={() => setOpen(null)} titulo="Cliente" largo>{open && <Ficha id={open} mudou={() => { setOpen(null); void load(); }} />}</Dialogo>
    </>
  );
}

function Ficha({ id, mudou }: { id: string; mudou: () => void }) {
  const { data: c, error } = useAdmin<Detail>(`clientes/${id}`, false); const [link, setLink] = useState<string | null>(null); const [proof, setProof] = useState(''); const [fault, setFault] = useState('');
  if (error) return <Aviso tipo="erro">{error}</Aviso>; if (!c) return <p>Abrindo ficha…</p>;
  const web = c.samePhone.filter((x) => x.origin === 'web'); const join = async () => { try { await api(`/api/admin/clientes/${c.id}/vincular`, { method: 'POST', body: { webId: link, proof } }); mudou(); } catch (e) { setFault(errorText(e)); } };
  return (
    <><dl className="ficha"><div><dt>Nome</dt><dd><b>{c.name}</b></dd></div><div><dt>Telefone</dt><dd><a href={`tel:${c.phone}`}>{phoneLabel(c.phone)}</a></dd></div><div><dt>E-mail</dt><dd>{c.email ?? 'não informado'}</dd></div><div><dt>Origem</dt><dd>{c.origin === 'web' ? 'Cadastro do site' : 'Ficha manual, sem acesso digital'}</dd></div></dl>
      {c.origin === 'manual' && web.length > 0 && <div className="vinculo"><p><b>Este telefone também está em uma conta do site.</b> Número igual não prova que é a mesma pessoa.</p>
        <label className="escolha">Conta<select className="entrada-solta" value={link ?? ''} onChange={(e) => setLink(e.target.value || null)}><option value="">Não vincular</option>{web.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
        {link && <><label className="escolha">Como você conferiu?<select className="entrada-solta" value={proof} onChange={(e) => setProof(e.target.value)}><option value="">Escolha</option><option value="telefone_conferido">Liguei para o número e a pessoa confirmou</option><option value="conferencia_presencial">Conferi pessoalmente na barbearia</option></select></label><p className="nota">A pessoa passa a ver o histórico desta ficha na conta dela. A ação fica registrada.</p><button type="button" className="bt bt-azul" disabled={!proof} onClick={join}>Vincular ficha à conta</button></>}{fault && <Aviso tipo="erro">{fault}</Aviso>}</div>}
      <h3>Histórico</h3>{c.history.length ? <ul className="historico">{c.history.map((h) => <li key={h.id}><span className="num">{dateShort(h.date)}, {hourLabel(h.hour)}</span><span>{STATUS[h.status]}</span><span className="selo">{h.serviceName ? `${h.serviceName} · ${brl(h.servicePriceCents!)}` : 'Serviço não informado'}</span></li>)}</ul> : <p className="nota">Nenhuma visita.</p>}</>
  );
}