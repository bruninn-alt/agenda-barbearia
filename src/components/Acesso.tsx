'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { api, ApiError, errorText } from '@/lib/api';
import { Aviso, Campo, Marca } from './ui';

function useForm(send: (d: FormData) => Promise<void>) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [fields, setFields] = useState<Record<string, string>>({});
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); if (busy) return; const form = e.currentTarget; setBusy(true); setError(''); setFields({});
    try { await send(new FormData(form)); } catch (x) {
      setError(errorText(x)); if (x instanceof ApiError) setFields(x.fields); setBusy(false);
      requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()); return;
    }
    setBusy(false);
  };
  return { busy, error, fields, onSubmit };
}
const text = (d: FormData, k: string) => String(d.get(k) ?? '');

export function EntrarForm({ onDone, criar }: { onDone: () => void; criar?: () => void }) {
  const f = useForm(async (d) => { await api('/api/auth/login', { method: 'POST', body: { usuario: text(d, 'usuario'), senha: text(d, 'senha'), manter: d.has('manter') } }); onDone(); });
  return (
    <form className="form" onSubmit={f.onSubmit} noValidate>
      {f.error && <Aviso tipo="erro">{f.error}</Aviso>}
      <Campo label="Usuário" name="usuario" autoComplete="username" autoCapitalize="none" spellCheck={false} required error={f.fields.usuario} />
      <Campo label="Senha" name="senha" type="password" autoComplete="current-password" required error={f.fields.senha} />
      <Marca name="manter">Manter conectado neste aparelho</Marca>
      <button className="bt bt-azul" disabled={f.busy}>{f.busy ? 'Entrando…' : 'Entrar'}</button>
      <p className="form-links"><Link href="/recuperar-senha">Esqueci minha senha</Link>{criar ? <button type="button" className="bt-texto" onClick={criar}>Criar conta</button> : <Link href="/criar-conta">Criar conta</Link>}</p>
    </form>
  );
}
export function CadastroForm({ onDone, entrar }: { onDone: () => void; entrar?: () => void }) {
  const f = useForm(async (d) => { await api('/api/auth/sign-up', { method: 'POST', body: { nome: text(d, 'nome'), usuario: text(d, 'usuario'), telefone: text(d, 'telefone'), email: text(d, 'email'), senha: text(d, 'senha'), confirmar: text(d, 'confirmar'), manter: d.has('manter') } }); onDone(); });
  return (
    <form className="form" onSubmit={f.onSubmit} noValidate>
      {f.error && <Aviso tipo="erro">{f.error}</Aviso>}
      <Campo label="Seu nome" name="nome" autoComplete="name" required error={f.fields.nome} />
      <Campo label="Celular com DDD" name="telefone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(11) 90000-0000" required error={f.fields.telefone} />
      <Campo label="E-mail de recuperação" name="email" type="email" inputMode="email" autoComplete="email" required error={f.fields.email} hint="Usado só para recuperar o acesso." />
      <Campo label="Usuário" name="usuario" autoComplete="username" autoCapitalize="none" spellCheck={false} required error={f.fields.usuario} hint="De 3 a 30: letras, números, ponto, hífen ou _." />
      <Campo label="Senha" name="senha" type="password" autoComplete="new-password" required error={f.fields.senha} hint="Pelo menos 15 caracteres. Uma frase funciona bem." />
      <Campo label="Repita a senha" name="confirmar" type="password" autoComplete="new-password" required error={f.fields.confirmar} />
      <Marca name="manter">Manter conectado neste aparelho</Marca>
      <button className="bt bt-azul" disabled={f.busy}>{f.busy ? 'Criando…' : 'Criar conta'}</button>
      <p className="form-links">{entrar ? <button type="button" className="bt-texto" onClick={entrar}>Já tenho conta</button> : <Link href="/entrar">Já tenho conta</Link>}<Link href="/privacidade">Privacidade</Link></p>
    </form>
  );
}
/** Páginas próprias de entrada. O destino é sempre interno e montado aqui, nunca lido do endereço. */
export function AcessoPagina({ modo, hora }: { modo: 'entrar' | 'criar'; hora: string | null }) {
  const done = () => { window.location.assign(hora ? `/reservar?hora=${hora}` : modo === 'criar' ? '/reservar' : '/minha-conta'); };
  return modo === 'entrar' ? <EntrarForm onDone={done} /> : <CadastroForm onDone={done} />;
}
export function RecuperarForm() {
  const [sent, setSent] = useState('');
  const f = useForm(async (d) => { setSent((await api<{ message: string }>('/api/auth/forgot-password', { method: 'POST', body: { email: text(d, 'email') } })).message); });
  if (sent) return <Aviso tipo="certo">{sent} Confira também a caixa de spam.</Aviso>;
  return <form className="form" onSubmit={f.onSubmit} noValidate>{f.error && <Aviso tipo="erro">{f.error}</Aviso>}<Campo label="E-mail da conta" name="email" type="email" autoComplete="email" required error={f.fields.email} /><button className="bt bt-azul" disabled={f.busy}>Enviar link</button></form>;
}
// O token chega depois do #: não vai para o servidor, para registros nem para o cabeçalho Referer.
const hashToken = () => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
export function RedefinirForm() {
  const [ok, setOk] = useState(false);
  const f = useForm(async (d) => { await api('/api/auth/reset-password', { method: 'POST', body: { token: hashToken() || 'link-ausente', senha: text(d, 'senha'), confirmar: text(d, 'confirmar') } }); history.replaceState(null, '', location.pathname); setOk(true); });
  if (ok) return <><Aviso tipo="certo">Senha alterada. Os outros aparelhos foram desconectados.</Aviso><p><Link className="bt bt-azul" href="/entrar">Entrar</Link></p></>;
  return (
    <form className="form" onSubmit={f.onSubmit} noValidate>
      {f.error && <Aviso tipo="erro">{f.error} {f.fields.token ? '' : <Link href="/recuperar-senha">Pedir novo link</Link>}</Aviso>}
      <Campo label="Nova senha" name="senha" type="password" autoComplete="new-password" required error={f.fields.senha} hint="Pelo menos 15 caracteres." />
      <Campo label="Repita a nova senha" name="confirmar" type="password" autoComplete="new-password" required error={f.fields.confirmar} />
      <button className="bt bt-azul" disabled={f.busy}>Salvar senha</button>
    </form>
  );
}
export function VerificarEmail() {
  const [state, setState] = useState<'pronto' | 'enviando' | 'certo' | string>('pronto');
  // Exige um toque: leitores automáticos de e-mail não consomem o link.
  const go = async () => { setState('enviando'); try { await api('/api/auth/verify-email', { method: 'POST', body: { token: hashToken() || 'link-ausente' } }); history.replaceState(null, '', location.pathname); setState('certo'); } catch (e) { setState(errorText(e)); } };
  if (state === 'certo') return <><Aviso tipo="certo">E-mail confirmado. A recuperação de senha está liberada.</Aviso><p><Link className="bt bt-azul" href="/minha-conta">Ir para Minha conta</Link></p></>;
  return <>{state !== 'pronto' && state !== 'enviando' && <Aviso tipo="erro">{state}</Aviso>}<button type="button" className="bt bt-azul" onClick={go} disabled={state === 'enviando'}>Confirmar meu e-mail</button></>;
}