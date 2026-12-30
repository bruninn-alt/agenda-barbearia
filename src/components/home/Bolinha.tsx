'use client';
import { useEffect, useRef } from 'react';
import { useMotionPreferences } from '@/hooks/useMotionPreferences';

const CLICAVEL = 'a[href], button:not(:disabled), summary, label, .painel'; const COMUM = 'dialog, input, textarea, select, iframe';
const LADO = 15, ABAIXO = 21;

/** Cursor normal do sistema, com uma bolinha pequena que vem logo atrás. Só existe com mouse. */
export function Bolinha() {
  const { animated } = useMotionPreferences(); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!animated || !el) return;
    let raf = 0, antes = 0, x = 0, y = 0, bx = 0, by = 0, ima: HTMLElement | null = null;
    const seguir = (agora: number) => {
      const k = 1 - Math.exp(-Math.min(40, agora - antes) / 70); antes = agora; bx += (x - bx) * k; by += (y - by) * k;
      const perto = Math.hypot(x - bx, y - by) < 0.2; if (perto) { bx = x; by = y; } el.style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0)`; raf = perto ? 0 : requestAnimationFrame(seguir);
    };
    const soltar = () => { if (ima) { ima.style.translate = ''; ima = null; } };
    const sumir = () => { el.removeAttribute('data-visivel'); soltar(); };
    const mover = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return; const alvo = e.target instanceof Element ? e.target : null; if (!alvo || alvo.closest(COMUM)) return sumir();
      x = e.clientX + LADO; y = e.clientY + ABAIXO; if (!el.hasAttribute('data-visivel')) { bx = x; by = y; el.setAttribute('data-visivel', ''); }
      el.toggleAttribute('data-quente', Boolean(alvo.closest(CLICAVEL)));
      // Botões grandes cedem até 7 px na direção do mouse.
      const b = alvo.closest<HTMLElement>('.bt-grande, .bt-cabecalho'); if (b !== ima) soltar(); if (b) { ima = b; const q = b.getBoundingClientRect(); b.style.translate = `${(((e.clientX - q.left) / q.width - 0.5) * 14).toFixed(1)}px ${(((e.clientY - q.top) / q.height - 0.5) * 10).toFixed(1)}px`; }
      if (!raf) { antes = performance.now(); raf = requestAnimationFrame(seguir); }
    };
    const rolar = () => { el.removeAttribute('data-quente'); soltar(); }; const sair = (e: PointerEvent) => { if (!e.relatedTarget) sumir(); };
    addEventListener('pointermove', mover, { passive: true }); addEventListener('scroll', rolar, { passive: true }); document.addEventListener('pointerout', sair);
    return () => { cancelAnimationFrame(raf); sumir(); removeEventListener('pointermove', mover); removeEventListener('scroll', rolar); document.removeEventListener('pointerout', sair); };
  }, [animated]);
  return <div className="bolinha" ref={ref} aria-hidden="true"><i /></div>;
}