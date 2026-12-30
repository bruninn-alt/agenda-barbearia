'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Aviso, Campo, Dialogo } from '@/components/ui';
import { api, errorText } from '@/lib/api';

const TABS = [['/admin', 'Agenda'], ['/admin/horarios', 'Horários'], ['/admin/servicos', 'Serviços'], ['/admin/pagina', 'Página'], ['/admin/clientes', 'Clientes']] as const;
export function Casca({ nome, site, children }: { nome: string; site: string; children: ReactNode }) {
  const path = usePathname(); const [menu, setMenu] = useState(false); const [senha, setSenha] = useState(false); const [msg, setMsg] = useState<{ t: 'certo' | 'erro'; m: string } | null>(null);
  const leave = async (all: boolean) => { await api(`/api/admin/auth/${all ? 'logout-all' : 'logout'}`, { method: 'POST', body: {} }).catch(() => undefined); window.location.assign('/admin/entrar'); };
  const change = async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = e.currentTarget; const d = Object.fromEntries(new FormData(f)) as Record<string, string>; if (d.nova !== d.repetir) { setMsg({ t: 'erro', m: 'As senhas são diferentes.' }); return; } try { await api('/api/admin/auth/password', { method: 'POST', body: { nova: d.nova, senhaAtual: d.senhaAtual } }); f.reset(); setMsg({ t: 'certo', m: 'Senha alterada. Os outros aparelhos foram desconectados.' }); } catch (x) { setMsg({ t: 'erro', m: errorText(x) }); } };
  return (
    <div className="painel-app">
      <header className="painel-topo"><p><b>Casa Modelo</b> · painel</p>
        <nav className="painel-abas" aria-label="Painel">{TABS.map(([h, t]) => <Link key={h} href={h} aria-current={path === h ? 'page' : undefined}>{t}</Link>)}</nav>
        <div className="painel-conta" onKeyDown={(e) => { if (e.key === 'Escape') setMenu(false); }}><button type="button" className="bt-texto" aria-expanded={menu} aria-controls="menu-conta" onClick={() => setMenu(!menu)}>{nome}</button>
          <div id="menu-conta" hidden={!menu}><a href={site} target="_blank" rel="noopener">Ver o site</a><button type="button" onClick={() => { setMenu(false); setMsg(null); setSenha(true); }}>Trocar senha</button><button type="button" onClick={() => leave(false)}>Sair</button><button type="button" onClick={() => leave(true)}>Sair de todos os aparelhos</button></div></div>
      </header>
      <main id="conteudo" className="painel-corpo">{children}</main>
      <Dialogo aberto={senha} fechar={() => setSenha(false)} titulo="Trocar senha"><form className="form" onSubmit={change}>{msg && <Aviso tipo={msg.t}>{msg.m}</Aviso>}<Campo label="Senha atual" name="senhaAtual" type="password" autoComplete="current-password" /><Campo label="Nova senha" name="nova" type="password" autoComplete="new-password" hint="Pelo menos 15 caracteres." /><Campo label="Repita a nova senha" name="repetir" type="password" autoComplete="new-password" /><button className="bt bt-azul">Salvar</button></form></Dialogo>
    </div>
  );
}