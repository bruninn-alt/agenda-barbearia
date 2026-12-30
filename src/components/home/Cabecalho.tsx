'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Assinatura } from '@/components/Assinatura';
import type { PageContent } from '@/lib/content';

export function Cabecalho({ brand, logado, trabalhos }: { brand: PageContent['brand']; logado: boolean; trabalhos: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); document.getElementById('abrir-menu')?.focus(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [open]);
  const links = [['#servicos', 'Serviços'], ...(trabalhos ? [['#trabalhos', 'Trabalhos']] : []), ['#local', 'Local']] as [string, string][];
  return (
    <header className="cabecalho" data-aberto={open || undefined}>
      <a href="#inicio" className="topo-marca"><Assinatura brand={brand} /><span className="so-leitor">, início</span></a>
      <nav id="menu" aria-label="Principal">{links.map(([h, t]) => <a key={h} href={h} onClick={() => setOpen(false)}>{t}</a>)}<Link href={logado ? '/minha-conta' : '/entrar'}>{logado ? 'Minha conta' : 'Entrar'}</Link></nav>
      <Link href="/reservar" className="bt bt-cabecalho">Reservar <span className="so-largo">horário</span></Link>
      <button type="button" id="abrir-menu" className="menu-botao" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}><span className="so-leitor">{open ? 'Fechar menu' : 'Abrir menu'}</span><i aria-hidden="true" /></button>
    </header>
  );
}