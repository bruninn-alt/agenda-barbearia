'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

const FORA = 'translateX(140vw)', COBRE = 'translateX(0)', PASSOU = 'translateX(-140vw)';
/** Na troca de página, a faixa do poste de barbeiro cruza a tela: cobre no clique e sai quando a página nova chega.
    Não segura a navegação nem os toques, e vai embora sozinha se a rede demorar. */
export function Cortina() {
  const ref = useRef<HTMLDivElement>(null), entrando = useRef<Animation | null>(null), prazo = useRef(0), antes = useRef<string | null>(null); const caminho = usePathname();
  const sair = useRef(() => { const el = ref.current, e = entrando.current; if (!el || !e) return; clearTimeout(prazo.current); entrando.current = null; void e.finished.then(() => { const a = el.animate([{ transform: COBRE }, { transform: PASSOU }], { duration: 420, easing: 'cubic-bezier(.3,0,.2,1)', fill: 'both' }); e.cancel(); a.onfinish = () => { a.cancel(); el.hidden = true; }; }).catch(() => undefined); });
  useEffect(() => {
    const clique = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest('a') : null, el = ref.current; if (!a || !el || entrando.current || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.origin !== location.origin || a.pathname === location.pathname || (a.pathname + location.pathname).includes('/admin') || document.documentElement.dataset.movimento !== 'animado') return;
      el.hidden = false; entrando.current = el.animate([{ transform: FORA }, { transform: COBRE }], { duration: 340, easing: 'cubic-bezier(.6,0,.7,1)', fill: 'both' }); prazo.current = window.setTimeout(() => sair.current(), 1200);
    };
    const voltou = (e: PageTransitionEvent) => { if (e.persisted) { entrando.current?.cancel(); entrando.current = null; if (ref.current) ref.current.hidden = true; } };
    document.addEventListener('click', clique, true); addEventListener('pageshow', voltou); return () => { document.removeEventListener('click', clique, true); removeEventListener('pageshow', voltou); };
  }, []);
  useEffect(() => { if (antes.current !== null && antes.current !== caminho) sair.current(); antes.current = caminho; }, [caminho]);
  return <div className="cortina" ref={ref} hidden aria-hidden="true" />;
}