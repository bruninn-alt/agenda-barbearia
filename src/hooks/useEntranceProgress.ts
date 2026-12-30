'use client';
import { useEffect, useRef, type RefObject } from 'react';

/**
 * Progresso 0–1 lido da rolagem real. A página rola como sempre; só o quadro exibido persegue a posição
 * com uma folga curta, para a roda do mouse não virar degraus. Um único rAF, parado quando não há o que mover.
 */
export function useEntranceProgress(ref: RefObject<HTMLElement | null>, enabled: boolean, onProgress: (p: number, raw: number) => void) {
  const cb = useRef(onProgress); useEffect(() => { cb.current = onProgress; });
  useEffect(() => {
    const el = ref.current; if (!el || !enabled) return;
    let raf = 0, shown = -1, last = 0, near = true;
    const read = () => { const b = el.getBoundingClientRect(); const run = b.height - window.innerHeight; return run > 0 ? Math.min(1, Math.max(0, -b.top / run)) : 0; };
    const tick = (now: number) => {
      raf = 0; const goal = read(); const dt = Math.min(64, now - last || 16); last = now;
      // Primeiro quadro, volta do histórico e âncoras vão direto, sem percorrer o caminho.
      shown = shown < 0 || Math.abs(goal - shown) > 0.45 ? goal : shown + (goal - shown) * (1 - Math.exp(-dt / 70));
      if (Math.abs(goal - shown) < 0.0008) shown = goal;
      cb.current(shown, goal); if (shown !== goal && near && !document.hidden) raf = requestAnimationFrame(tick);
    };
    const ask = () => { if (!raf && near && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const io = new IntersectionObserver(([e]) => { const was = near; near = e!.isIntersecting; if (near || was) { near = near || was; ask(); near = e!.isIntersecting; } }, { rootMargin: '10%' });
    const ro = new ResizeObserver(ask); io.observe(el); ro.observe(el);
    window.addEventListener('scroll', ask, { passive: true }); window.addEventListener('resize', ask); window.addEventListener('pageshow', ask); document.addEventListener('visibilitychange', ask); ask();
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); window.removeEventListener('scroll', ask); window.removeEventListener('resize', ask); window.removeEventListener('pageshow', ask); document.removeEventListener('visibilitychange', ask); };
  }, [ref, enabled]);
}