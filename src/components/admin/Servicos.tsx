'use client';
import { useState, type FormEvent } from 'react';
import type { Service, Tool } from '@/domain/content';
import { Aviso, Campo, Dialogo } from '@/components/ui';
import { useAdmin } from '@/hooks/useAdmin';
import { api, ApiError, errorText } from '@/lib/api';
import { brl } from '@/lib/time';

const STATUS = { draft: 'Rascunho', active: 'Ativo', inactive: 'Desativado' };
const TOOLS: [Tool, string][] = [['nenhuma', 'Nenhuma'], ['tesoura', 'Tesoura'], ['maquina', 'Máquina'], ['pincel', 'Pincel'], ['navalha', 'Navalha'], ['pente', 'Pente']];
/** "45", "45,5" e "1.045,00" viram centavos inteiros. Texto inválido vira null. */
export function cents(v: string): number | null { const t = v.replace(/[R$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); return /^\d{1,5}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : null; }
const money = (c: number) => (c / 100).toFixed(2).replace('.', ',');

export function Servicos() {
  const { data, setData, error, load } = useAdmin<{ services: Service[]; averageCents: number | null }>('servicos');
  const [edit, setEdit] = useState<Service | 'novo' | null>(null); const [msg, setMsg] = useState<{ t: 'certo' | 'erro'; m: string } | null>(null); const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>, ok: string) => { setBusy(true); setMsg(null); try { await work(); setMsg({ t: 'certo', m: ok }); } catch (e) { setMsg({ t: 'erro', m: errorText(e) }); } setBusy(false); await load(); };
  const move = (i: number, n: number) => { const l = [...data!.services]; const [x] = l.splice(i, 1); l.splice(i + n, 0, x!); setData({ ...data!, services: l }); void run(() => api('/api/admin/servicos/ordem', { method: 'PUT', body: { ids: l.map((s) => s.id) } }), 'Ordem salva.'); };
  const status = (s: Service, to: Service['status']) => run(() => api(`/api/admin/servicos/${s.id}`, { method: 'PUT', body: { version: s.version, service: { name: s.name, description: s.description, priceCents: s.priceCents, category: s.category, tool: s.tool, status: to } } }), to === 'active' ? `${s.name} está no site.` : `${s.name} saiu do site. O histórico das visitas continua igual.`);
  const average = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('media') ?? '').trim(); const c = v ? cents(v) : null; if (v && c === null) { setMsg({ t: 'erro', m: 'Escreva o valor como 45,00.' }); return; } void run(() => api('/api/admin/servicos/media', { method: 'PUT', body: { cents: c } }), c === null ? 'Média removida. A previsão mostra só valores registrados.' : 'Média salva.'); };
  return (
    <>
      <div className="painel-barra"><h1>Serviços</h1><button type="button" className="bt bt-azul" onClick={() => setEdit('novo')}>Novo serviço</button></div>
      {msg && <Aviso tipo={msg.t}>{msg.m}</Aviso>}{error && <Aviso tipo="erro">{error}</Aviso>}
      <ul className="servicos-lista">{data?.services.map((s, i) => (
        <li key={s.id} data-estado={s.status}><div className="servico-dados"><b>{s.name}</b><span className="num">{brl(s.priceCents)}</span><small>{STATUS[s.status]}{s.example && ' · exemplo'} · {s.category}{s.tool !== 'nenhuma' && ` · ${TOOLS.find((t) => t[0] === s.tool)![1].toLowerCase()}`}</small></div>
          <div className="servico-acoes"><button type="button" className="bt-icone" aria-label={`Subir ${s.name}`} disabled={i === 0 || busy} onClick={() => move(i, -1)}>↑</button><button type="button" className="bt-icone" aria-label={`Descer ${s.name}`} disabled={i === data.services.length - 1 || busy} onClick={() => move(i, 1)}>↓</button><button type="button" className="bt bt-linha bt-curto" onClick={() => setEdit(s)} aria-label={`Editar ${s.name}`}>Editar</button><button type="button" className="bt bt-linha bt-curto" disabled={busy} onClick={() => status(s, s.status === 'active' ? 'inactive' : 'active')} aria-label={`${s.status === 'active' ? 'Desativar' : 'Ativar'} ${s.name}`}>{s.status === 'active' ? 'Desativar' : 'Ativar'}</button></div></li>))}</ul>
      {data && !data.services.length && <p className="painel-vazio-lista">Nenhum serviço cadastrado.</p>}
      {data && <form className="media" onSubmit={average}><h2>Valor médio estimado</h2><p className="nota">Usado só na previsão do dia, para visitas sem serviço definido. É uma estimativa sua, não um registro de vendas. O cliente não vê.</p><div className="linha-campo"><Campo key={data.averageCents ?? 'vazio'} label="Média por visita (R$)" name="media" inputMode="decimal" defaultValue={data.averageCents === null ? '' : money(data.averageCents)} /><button className="bt bt-azul" disabled={busy}>Salvar média</button></div></form>}
      <Dialogo aberto={edit !== null} fechar={() => setEdit(null)} titulo={edit === 'novo' ? 'Novo serviço' : 'Editar serviço'}>{edit && <Editor s={edit === 'novo' ? null : edit} pronto={(n, on) => { setEdit(null); setMsg({ t: 'certo', m: on ? `${n} salvo e atualizado no site.` : `${n} salvo. Ainda não aparece no site.` }); void load(); }} />}</Dialogo>
    </>
  );
}

function Editor({ s, pronto }: { s: Service | null; pronto: (name: string, active: boolean) => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({}); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; const priceCents = d.preco!.trim() ? cents(d.preco!) : 0;
    if (priceCents === null) { setErrors({ priceCents: 'Escreva o valor como 45,00.' }); return; } setBusy(true); setErrors({}); setError('');
    const service = { name: d.nome, description: d.descricao, priceCents, category: d.categoria, tool: d.ferramenta, status: d.estado };
    try { if (s) await api(`/api/admin/servicos/${s.id}`, { method: 'PUT', body: { version: s.version, service } }); else await api('/api/admin/servicos', { method: 'POST', body: service }); pronto(d.nome!, d.estado === 'active'); }
    catch (x) { if (x instanceof ApiError) setErrors(Object.fromEntries(Object.entries(x.fields).map(([k, v]) => [k.replace(/^service\./, ''), v]))); setError(errorText(x)); setBusy(false); }
  };
  return (
    <form className="form" onSubmit={send} noValidate>{error && <Aviso tipo="erro">{error}</Aviso>}
      <Campo label="Nome" name="nome" defaultValue={s?.name} error={errors.name} maxLength={60} /><Campo label="Preço (R$)" name="preco" inputMode="decimal" defaultValue={s ? money(s.priceCents) : ''} error={errors.priceCents} />
      <Campo label="Descrição curta" name="descricao" defaultValue={s?.description} error={errors.description} maxLength={160} /><Campo label="Categoria" name="categoria" defaultValue={s?.category ?? 'Cabelo'} error={errors.category} maxLength={40} />
      <label className="escolha">Ferramenta na página<select className="entrada-solta" name="ferramenta" defaultValue={s?.tool ?? 'nenhuma'}>{TOOLS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
      <label className="escolha">Situação<select className="entrada-solta" name="estado" defaultValue={s?.status ?? 'draft'}><option value="draft">Rascunho: só você vê</option><option value="active">Ativo: aparece no site</option><option value="inactive">Desativado</option></select></label>
      <button className="bt bt-azul" disabled={busy}>Salvar serviço</button></form>
  );
}