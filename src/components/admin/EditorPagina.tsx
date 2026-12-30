'use client';
import { useRef, useState, type ReactNode } from 'react';
import type { editorState } from '@/domain/content';
import { Aviso, Campo, Dialogo, Marca } from '@/components/ui';
import { useAdmin } from '@/hooks/useAdmin';
import { api, ApiError, errorText } from '@/lib/api';
import type { PageContent } from '@/lib/content';
import { normalizePhone, phoneLabel } from '@/lib/time';

type State = Awaited<ReturnType<typeof editorState>>;
type Full = State & { whatsapp: { transport: 'cloud' | 'local'; active: boolean; missing: string[] }; queue: { pending: number; accepted: number; delivered: number; failed: number }; reminderHours: number[]; remindersEnabled: boolean };
const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const when = (iso: string | null) => (iso ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '');
const Bloco = ({ t, children, aberto }: { t: string; children: ReactNode; aberto?: boolean }) => <details className="bloco" open={aberto}><summary>{t}</summary><div className="form">{children}</div></details>;
const Texto = ({ label, value, set, rows = 3, max, error }: { label: string; value: string; set: (v: string) => void; rows?: number; max: number; error?: string }) => <label className="escolha">{label}<textarea className="entrada-solta" rows={rows} maxLength={max} value={value} onChange={(e) => set(e.target.value)} aria-invalid={Boolean(error) || undefined} />{error && <span className="campo-erro">{error}</span>}</label>;

function Enviar({ label, done }: { label: string; done: (id: string) => void }) {
  const [state, setState] = useState(''); const input = useRef<HTMLInputElement>(null);
  const send = async (f: File | undefined) => {
    if (!f) return; if (f.size > 12 * 1024 * 1024) { setState('Envie uma imagem de até 12 MB.'); return; } setState('Enviando…');
    try { const r = await fetch('/api/admin/pagina/imagem', { method: 'POST', body: f, headers: { 'content-type': 'application/octet-stream' } }); const d = await r.json() as { id: string; error?: { message: string } }; if (!r.ok) throw new Error(d.error?.message); setState(''); done(d.id); } catch (e) { setState((e as Error).message || 'Não foi possível enviar.'); } if (input.current) input.current.value = '';
  };
  return <div className="enviar"><input ref={input} type="file" className="so-leitor" tabIndex={-1} aria-label={label} accept="image/jpeg,image/png,image/webp" onChange={(e) => send(e.target.files?.[0])} /><button type="button" className="bt bt-linha" onClick={() => input.current?.click()}>{label}</button><span role="status">{state}</span></div>;
}
 
function Foco({ id, titulo, ratio, value, set }: { id: string; titulo: string; ratio: string; value: { x: number; y: number }; set: (v: { x: number; y: number }) => void }) {
  return <fieldset className="foco"><legend>{titulo}</legend><div style={{ aspectRatio: ratio }}><img src={`/midia/${id}/960`} alt="" style={{ objectPosition: `${value.x}% ${value.y}%` }} /></div><label>Horizontal<input type="range" min={0} max={100} value={value.x} onChange={(e) => set({ ...value, x: Number(e.target.value) })} /></label><label>Vertical<input type="range" min={0} max={100} value={value.y} onChange={(e) => set({ ...value, y: Number(e.target.value) })} /></label></fieldset>;
}

export function EditorPagina() {
  const { data, error } = useAdmin<Full>('pagina', false);
  return <><div className="painel-barra"><h1>Página</h1></div>{error && <Aviso tipo="erro">{error}</Aviso>}{data ? <Editor inicial={data} /> : !error && <p>Abrindo página…</p>}</>;
}

function Editor({ inicial }: { inicial: Full }) {
  const [c, setC] = useState<PageContent>(inicial.content); const [st, setSt] = useState<State>(inicial); const [dirty, setDirty] = useState(false); const [errors, setErrors] = useState<Record<string, string>>({}); const [msg, setMsg] = useState<{ t: 'certo' | 'erro'; m: string } | null>(null); const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'celular' | 'computador'>('celular'); const [turn, setTurn] = useState(0); const [ask, setAsk] = useState<'publicar' | 'restaurar' | 'descartar' | null>(null);
  const [tel, setTel] = useState(phoneLabel(c.phone)); const [zap, setZap] = useState(c.whatsapp ? phoneLabel(c.whatsapp) : '');
  const up = (f: (d: PageContent) => void) => { setC((x) => { const n = structuredClone(x); f(n); return n; }); setDirty(true); };
  const run = async (work: () => Promise<State>, ok: string, reset = false) => { setBusy(true); setMsg(null); setErrors({}); try { const r = await work(); setSt(r); if (reset) { setC(r.content); setTel(phoneLabel(r.content.phone)); setZap(r.content.whatsapp ? phoneLabel(r.content.whatsapp) : ''); } setDirty(false); setTurn((t) => t + 1); setMsg({ t: 'certo', m: ok }); setAsk(null); setBusy(false); return true; } catch (e) { if (e instanceof ApiError) setErrors(e.fields); setMsg({ t: 'erro', m: e instanceof ApiError && Object.keys(e.fields).length ? `Confira: ${Object.values(e.fields)[0]}` : errorText(e) }); setAsk(null); setBusy(false); return false; } };
  const put = () => api<State>('/api/admin/pagina', { method: 'PUT', body: c }); const save = () => run(put, 'Rascunho salvo. O site publicado não mudou.');
  const publish = () => run(async () => { if (dirty || !st.hasDraft) await put(); return api<State>('/api/admin/pagina/publicar', { method: 'POST', body: {} }); }, 'Página publicada.');
  const h = c.hero, cover = h.cover; const move = <T,>(l: T[], i: number, n: number) => { const [x] = l.splice(i, 1); l.splice(i + n, 0, x!); };
  return (
    <div className="editor">
      <div className="editor-campos">
        <div className="editor-barra"><p className="nota" role="status">{dirty ? 'Alterações ainda não salvas.' : st.hasDraft ? `Rascunho salvo em ${when(st.draftAt)}.` : st.publishedAt ? `Publicada em ${when(st.publishedAt)}.` : 'Versão inicial no ar.'}</p>
          <p className="acoes"><button type="button" className="bt bt-linha" disabled={busy || !dirty} onClick={save}>Salvar rascunho</button><button type="button" className="bt bt-azul" disabled={busy || (!dirty && !st.hasDraft)} onClick={() => setAsk('publicar')}>Publicar</button></p></div>
        {msg && <Aviso tipo={msg.t}>{msg.m}</Aviso>}
        <Bloco t="Abertura e marca" aberto>
          <Campo label="Título" value={h.title} maxLength={60} error={errors['hero.title']} onChange={(e) => up((d) => { d.hero.title = e.target.value; })} /><Campo label="Subtítulo" value={h.subtitle} maxLength={120} error={errors['hero.subtitle']} onChange={(e) => up((d) => { d.hero.subtitle = e.target.value; })} />
          <label className="escolha">Imagem de abertura<select className="entrada-solta" value={h.mode} onChange={(e) => up((d) => { d.hero.mode = e.target.value as 'cena'; })}><option value="cena">Cena animada da barbearia</option><option value="imagem" disabled={!cover}>Capa estática com foto</option></select></label>
          <p className="nota">Uma foto nova não combina com a animação atual. Por isso ela entra como capa estática até que uma sequência seja preparada para ela.</p>
          <Enviar label={cover ? 'Trocar capa' : 'Enviar capa'} done={(id) => up((d) => { d.hero.cover = { mediaId: id, alt: d.hero.cover?.alt || 'Fachada da Casa Modelo', desktop: { x: 50, y: 50 }, mobile: { x: 50, y: 50 } }; d.hero.mode = 'imagem'; })} />
          {cover && <><Campo label="Descrição da capa para quem não vê" value={cover.alt} maxLength={160} error={errors['hero.cover.alt']} onChange={(e) => up((d) => { d.hero.cover!.alt = e.target.value; })} /><div className="focos"><Foco id={cover.mediaId} titulo="Enquadramento no computador" ratio="16/9" value={cover.desktop} set={(v) => up((d) => { d.hero.cover!.desktop = v; })} /><Foco id={cover.mediaId} titulo="Enquadramento no celular" ratio="9/16" value={cover.mobile} set={(v) => up((d) => { d.hero.cover!.mobile = v; })} /></div></>}
          <div className="lado"><Campo label="Marca" value={c.brand.first} maxLength={40} error={errors['brand.first']} onChange={(e) => up((d) => { d.brand.first = e.target.value; })} /><Campo label="Complemento" value={c.brand.second} maxLength={40} onChange={(e) => up((d) => { d.brand.second = e.target.value; })} /></div>
          <p className="nota">Envie o emblema oficial em PNG ou WebP com fundo transparente. Sem ele, o site usa o nome em texto.</p><div className="acoes"><Enviar label={c.brand.logoId ? 'Trocar emblema' : 'Enviar emblema'} done={(id) => up((d) => { d.brand.logoId = id; })} />{c.brand.logoId && <button type="button" className="bt-texto" onClick={() => up((d) => { d.brand.logoId = null; })}>Voltar ao nome em texto</button>}</div>
        </Bloco>
        <Bloco t="Profissional e sobre">
          <Campo label="Nome do profissional" value={c.professional.name} maxLength={40} error={errors['professional.name']} onChange={(e) => up((d) => { d.professional.name = e.target.value; })} />
          <Texto label="Mensagem curta" value={c.professional.message} max={400} set={(v) => up((d) => { d.professional.message = v; })} /><Texto label="Sobre a barbearia" value={c.about} max={600} rows={4} set={(v) => up((d) => { d.about = v; })} />
          <div className="acoes"><Enviar label={c.professional.portraitId ? 'Trocar retrato' : 'Enviar retrato'} done={(id) => up((d) => { d.professional.portraitId = id; d.professional.portraitAlt ||= `Retrato de ${d.professional.name}`; })} />{c.professional.portraitId && <button type="button" className="bt-texto" onClick={() => up((d) => { d.professional.portraitId = null; })}>Remover retrato</button>}</div>
          {c.professional.portraitId && <Campo label="Descrição do retrato" value={c.professional.portraitAlt} maxLength={160} onChange={(e) => up((d) => { d.professional.portraitAlt = e.target.value; })} />}
        </Bloco>
        <Bloco t="Endereço e contato">
          <Campo label="Rua e número" value={c.address.street} maxLength={120} error={errors['address.street']} onChange={(e) => up((d) => { d.address.street = e.target.value; })} />
          <div className="lado"><Campo label="Bairro" value={c.address.district} maxLength={60} onChange={(e) => up((d) => { d.address.district = e.target.value; })} /><Campo label="CEP" value={c.address.zip} maxLength={9} error={errors['address.zip'] && 'Use 00000-000.'} onChange={(e) => up((d) => { d.address.zip = e.target.value; })} /></div>
          <div className="lado"><Campo label="Cidade" value={c.address.city} maxLength={60} onChange={(e) => up((d) => { d.address.city = e.target.value; })} /><Campo label="Estado" value={c.address.state} maxLength={2} error={errors['address.state'] && 'Use a sigla, como SP.'} onChange={(e) => up((d) => { d.address.state = e.target.value.toUpperCase(); })} /></div>
          <Campo label="Link do mapa" type="url" value={c.address.mapsUrl} error={errors['address.mapsUrl']} onChange={(e) => up((d) => { d.address.mapsUrl = e.target.value; })} /><Campo label="Link das avaliações no Google" type="url" value={c.address.reviewsUrl ?? ''} error={errors['address.reviewsUrl']} onChange={(e) => up((d) => { d.address.reviewsUrl = e.target.value || null; })} />
          <div className="lado"><Campo label="Telefone" type="tel" value={tel} error={errors.phone} onChange={(e) => { setTel(e.target.value); up((d) => { d.phone = normalizePhone(e.target.value) ?? e.target.value; }); }} /><Campo label="WhatsApp" type="tel" value={zap} error={errors.whatsapp} hint="Vazio: não aparece no site." onChange={(e) => { setZap(e.target.value); up((d) => { d.whatsapp = e.target.value ? normalizePhone(e.target.value) ?? e.target.value : null; }); }} /></div>
          <Campo label="Instagram" value={c.instagram ?? ''} maxLength={31} hint="Só o nome do perfil." error={errors.instagram} onChange={(e) => up((d) => { d.instagram = e.target.value.replace(/^@/, '') || null; })} />
        </Bloco>
        <Bloco t="Expediente"><p className="nota">Informa quando a loja abre. Não publica horários: isso é feito em Horários.</p>
          {[1, 2, 3, 4, 5, 6, 0].map((n) => { const i = c.hours.findIndex((x) => x.day === n), d = c.hours[i]!; return <div key={n} className="expediente-linha"><Marca checked={d.open !== null} onChange={(e) => up((x) => { x.hours[i] = e.target.checked ? { day: n, open: '09:00', close: '20:00' } : { day: n, open: null, close: null }; })}>{DAYS[n]}</Marca>{d.open !== null ? <><input type="time" className="entrada-solta" aria-label={`${DAYS[n]}, abre`} value={d.open} onChange={(e) => up((x) => { x.hours[i]!.open = e.target.value; })} /><input type="time" className="entrada-solta" aria-label={`${DAYS[n]}, fecha`} value={d.close!} onChange={(e) => up((x) => { x.hours[i]!.close = e.target.value; })} /></> : <span className="nota">fechado</span>}{errors[`hours.${i}`] && <span className="campo-erro">{errors[`hours.${i}`]}</span>}</div>; })}
          <Campo label="Observação" value={c.hoursNote} maxLength={120} onChange={(e) => up((d) => { d.hoursNote = e.target.value; })} />
        </Bloco>
        <Bloco t={`Galeria (${c.gallery.length})`}>
          <ul className="galeria-lista">{c.gallery.map((g, i) => <li key={g.mediaId}><img src={`/midia/${g.mediaId}/480`} alt="" loading="lazy" /><div className="form"><Campo label="Descrição para quem não vê" value={g.alt} maxLength={160} error={errors[`gallery.${i}.alt`]} onChange={(e) => up((d) => { d.gallery[i]!.alt = e.target.value; })} /><div className="lado"><Campo label="Categoria" value={g.category} maxLength={30} error={errors[`gallery.${i}.category`]} onChange={(e) => up((d) => { d.gallery[i]!.category = e.target.value; })} /><Campo label="Legenda" value={g.caption} maxLength={80} onChange={(e) => up((d) => { d.gallery[i]!.caption = e.target.value; })} /></div><Marca checked={g.example} onChange={(e) => up((d) => { d.gallery[i]!.example = e.target.checked; })}>Imagem de demonstração</Marca>
            <div className="acoes"><button type="button" className="bt-icone" aria-label={`Subir foto ${i + 1}`} disabled={i === 0} onClick={() => up((d) => move(d.gallery, i, -1))}>↑</button><button type="button" className="bt-icone" aria-label={`Descer foto ${i + 1}`} disabled={i === c.gallery.length - 1} onClick={() => up((d) => move(d.gallery, i, 1))}>↓</button><button type="button" className="bt-texto" aria-label={`Remover foto ${i + 1}`} onClick={() => up((d) => { d.gallery.splice(i, 1); })}>Remover</button></div></div></li>)}</ul>
          {c.gallery.length < 60 && <Enviar label="Adicionar foto" done={(id) => up((d) => { d.gallery.push({ mediaId: id, alt: '', category: 'Cortes', caption: '', example: false }); })} />}
        </Bloco>
        <Bloco t={`Perguntas (${c.faq.length})`}>{c.faq.map((f, i) => <div key={i} className="pergunta"><Campo label={`Pergunta ${i + 1}`} value={f.q} maxLength={120} error={errors[`faq.${i}.q`]} onChange={(e) => up((d) => { d.faq[i]!.q = e.target.value; })} /><Texto label="Resposta" value={f.a} max={500} error={errors[`faq.${i}.a`]} set={(v) => up((d) => { d.faq[i]!.a = v; })} /><div className="acoes"><button type="button" className="bt-icone" aria-label={`Subir pergunta ${i + 1}`} disabled={i === 0} onClick={() => up((d) => move(d.faq, i, -1))}>↑</button><button type="button" className="bt-icone" aria-label={`Descer pergunta ${i + 1}`} disabled={i === c.faq.length - 1} onClick={() => up((d) => move(d.faq, i, 1))}>↓</button><button type="button" className="bt-texto" aria-label={`Remover pergunta ${i + 1}`} onClick={() => up((d) => { d.faq.splice(i, 1); })}>Remover</button></div></div>)}{c.faq.length < 12 && <button type="button" className="bt bt-linha" onClick={() => up((d) => { d.faq.push({ q: '', a: '' }); })}>Adicionar pergunta</button>}</Bloco>
        <Bloco t="Lembretes por WhatsApp"><Lembretes inicial={inicial} /></Bloco>
        <div className="acoes">{st.hasDraft && <button type="button" className="bt-texto" onClick={() => setAsk('descartar')}>Descartar rascunho</button>}{st.canRestore && <button type="button" className="bt-texto" onClick={() => setAsk('restaurar')}>Restaurar versão anterior</button>}</div>
      </div>
      <aside className="editor-previa" aria-label="Prévia"><div className="abas"><button type="button" aria-pressed={view === 'celular'} onClick={() => setView('celular')}>Celular</button><button type="button" aria-pressed={view === 'computador'} onClick={() => setView('computador')}>Computador</button></div>
        <div className={`moldura moldura-${view}`}><iframe key={`${view}-${turn}`} src="/admin/previa" title={`Prévia no ${view}`} /></div><p className="nota">{dirty ? 'Salve o rascunho para atualizar a prévia.' : 'Prévia do rascunho. Só você vê.'} <a href="/admin/previa" target="_blank" rel="noopener">Abrir em tela cheia</a></p></aside>
      <Dialogo aberto={ask !== null} fechar={() => setAsk(null)} titulo={{ publicar: 'Publicar esta versão?', restaurar: 'Restaurar a versão anterior?', descartar: 'Descartar o rascunho?' }[ask ?? 'publicar']}><p>{{ publicar: 'O site muda agora para todos. Quem estiver escolhendo um horário continua de onde parou. A versão atual fica guardada para restauração.', restaurar: `Volta ao ar a versão publicada em ${when(st.previousAt)}. Você pode desfazer restaurando de novo. O rascunho continua guardado.`, descartar: 'As alterações do rascunho são apagadas. O site publicado não muda.' }[ask ?? 'publicar']}</p>
        <p className="acoes"><button type="button" className={`bt ${ask === 'descartar' ? 'bt-perigo' : 'bt-azul'}`} disabled={busy} onClick={() => void (ask === 'publicar' ? publish() : ask === 'restaurar' ? run(() => api<State>('/api/admin/pagina/restaurar', { method: 'POST', body: {} }), 'Versão anterior no ar.', !st.hasDraft && !dirty) : run(() => api<State>('/api/admin/pagina', { method: 'DELETE' }), 'Rascunho descartado.', true))}>{{ publicar: 'Publicar agora', restaurar: 'Restaurar', descartar: 'Descartar' }[ask ?? 'publicar']}</button><button type="button" className="bt bt-linha" onClick={() => setAsk(null)}>Voltar</button></p></Dialogo>
    </div>
  );
}

function Lembretes({ inicial: d }: { inicial: Full }) {
  const [on, setOn] = useState(d.remindersEnabled); const [hours, setHours] = useState(d.reminderHours); const [msg, setMsg] = useState<{ t: 'certo' | 'erro'; m: string } | null>(null); const w = d.whatsapp, q = d.queue;
  const save = async () => { try { await api('/api/admin/pagina/lembretes', { method: 'PUT', body: { hours, enabled: on } }); setMsg({ t: 'certo', m: 'Opções salvas. Valem para as próximas reservas.' }); } catch (e) { setMsg({ t: 'erro', m: errorText(e) }); } };
  return <><p className="estado-canal" data-ativo={w.active || undefined}><b>{w.active ? 'Integração ativa' : 'Integração pendente'}</b>{!w.active && <span> Nenhuma mensagem sai para clientes. {w.transport === 'cloud' ? `Falta configurar no servidor: ${w.missing.join(', ')}.` : 'Os lembretes ficam em uma caixa de teste local.'}</span>}</p>
    <p className="nota num">Na fila {q.pending} · aceitos pelo canal {q.accepted} · entregues {q.delivered} · com falha {q.failed}</p>
    <Marca checked={on} onChange={(e) => setOn(e.target.checked)}>Programar lembretes para quem autorizou</Marca><div className="acoes">{[48, 24, 12, 3].map((n) => <Marca key={n} checked={hours.includes(n)} onChange={(e) => setHours(e.target.checked ? [...hours, n] : hours.filter((x) => x !== n))}>{n}h antes</Marca>)}</div>
    {msg && <Aviso tipo={msg.t}>{msg.m}</Aviso>}<p><button type="button" className="bt bt-linha" onClick={save}>Salvar lembretes</button></p></>;
}