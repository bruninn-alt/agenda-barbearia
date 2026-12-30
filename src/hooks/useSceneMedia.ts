'use client';
import { useEffect, useRef, type RefObject } from 'react';
import { Filme, sceneKind, type Quad } from '@/components/home/filme';

/**
 * Liga a sequência ao palco. O poster já está no HTML; o canvas só aparece quando tem o primeiro quadro.
 * Baixa depois do carregamento da página, pausa fora da tela ou com a aba oculta e troca de formato ao girar.
 */
export function useSceneMedia(stage: RefObject<HTMLElement | null>, canvas: RefObject<HTMLCanvasElement | null>, enabled: boolean) {
  const film = useRef<Filme | null>(null); const at = useRef(0);
  useEffect(() => {
    const s = stage.current, c = canvas.current; if (!s || !c || !enabled || typeof createImageBitmap !== 'function') return;
    let ready = false, visible = true, idle = 0; const mq = matchMedia('(orientation: portrait)');
    const make = () => { film.current?.destroy(); delete s.dataset.pronto; const f = new Filme(c, sceneKind(), () => { s.dataset.pronto = ''; }); film.current = f; f.resize(s.clientWidth, s.clientHeight); f.seek(at.current); play(); };
    const play = () => film.current?.play(ready && visible && !document.hidden);
    const begin = () => { if (!ready) { ready = true; play(); } };
    make();
    const ro = new ResizeObserver(() => film.current?.resize(s.clientWidth, s.clientHeight)); ro.observe(s);
    const io = new IntersectionObserver(([e]) => { visible = e!.isIntersecting; play(); }, { rootMargin: '25%' }); io.observe(s);
    // Texto, agenda e fontes primeiro. A cena começa a baixar no ocioso ou na primeira rolagem.
    const later = () => { idle = 'requestIdleCallback' in window ? requestIdleCallback(begin, { timeout: 1500 }) : (setTimeout(begin, 300) as unknown as number); };
    if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true });
    window.addEventListener('scroll', begin, { once: true, passive: true }); document.addEventListener('visibilitychange', play); mq.addEventListener('change', make);
    return () => { film.current?.destroy(); film.current = null; delete s.dataset.pronto; ro.disconnect(); io.disconnect(); if ('cancelIdleCallback' in window) cancelIdleCallback(idle); window.removeEventListener('load', later); window.removeEventListener('scroll', begin); document.removeEventListener('visibilitychange', play); mq.removeEventListener('change', make); };
  }, [stage, canvas, enabled]);
  return { seek: (p: number) => { at.current = p; film.current?.seek(p); }, quad: (): Quad | null => film.current?.quad() ?? null };
}