'use client';
import { useEffect, type RefObject } from 'react';

/** Escreve --s de 0 a 1 enquanto o elemento cruza a tela. Só escuta a rolagem quando ele está visível. */
export function useSectionProgress(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const el = ref.current; if (!el) return; if (!enabled) { el.style.removeProperty('--s'); return; }
    let raf = 0; const paint = () => { raf = 0; const b = el.getBoundingClientRect(); el.style.setProperty('--s', Math.min(1, Math.max(0, (innerHeight - b.top) / (innerHeight + b.height))).toFixed(4)); };
    const ask = () => { raf ||= requestAnimationFrame(paint); };
    const io = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { addEventListener('scroll', ask, { passive: true }); ask(); } else removeEventListener('scroll', ask); }); io.observe(el);
    return () => { io.disconnect(); removeEventListener('scroll', ask); cancelAnimationFrame(raf); };
  }, [ref, enabled]);
}