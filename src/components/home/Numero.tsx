'use client';
import { useEffect, useRef } from 'react';
import { useMotionPreferences } from '@/hooks/useMotionPreferences';
import { useSectionProgress } from '@/hooks/useSectionProgress';
import { espuma } from './espuma';

/** O número da casa coberto de espuma. A rolagem passa a navalha e deixa o algarismo limpo. */
export function Numero({ n }: { n: string }) {
  const caixa = useRef<HTMLParagraphElement>(null), tinta = useRef<HTMLSpanElement>(null), base = useRef<HTMLElement>(null), tela = useRef<HTMLCanvasElement>(null);
  const { animated } = useMotionPreferences(); useSectionProgress(caixa, animated);
  useEffect(() => {
    const p = caixa.current, t = tinta.current, b = base.current, c = tela.current; if (!animated || !p || !t || !b || !c) return; let largura = 0, vivo = true;
    const cobrir = () => {
      const q = t.getBoundingClientRect(); if (!vivo || !q.width || Math.abs(q.width - largura) < 1) return; largura = q.width; p.style.setProperty('--w', `${q.width}px`);
      const css = getComputedStyle(t), corpo = parseFloat(css.fontSize), borda = corpo * 0.12, w = q.width + borda * 2, h = q.height + borda * 2, k = Math.min(2, devicePixelRatio || 1); const chao = b.getBoundingClientRect().bottom - q.top + borda;
      c.width = w * k; c.height = h * k; c.style.width = `${w}px`; c.style.height = `${h}px`; c.style.left = c.style.top = `${-borda}px`; p.style.setProperty('--borda', `${borda}px`);
      // Máscara com os mesmos algarismos, nas posições reais do texto.
      const m = document.createElement('canvas'); m.width = w; m.height = h; const mg = m.getContext('2d', { willReadFrequently: true })!; mg.font = `${css.fontWeight} ${corpo}px ${css.fontFamily}`; const letras = t.firstChild!;
      [...n].forEach((s, i) => { const r = document.createRange(); r.setStart(letras, i); r.setEnd(letras, i + 1); mg.fillText(s, r.getBoundingClientRect().left - q.left + borda, chao); }); const px = mg.getImageData(0, 0, m.width, m.height).data;
      const g = c.getContext('2d')!, sprite = espuma(); g.setTransform(k, 0, 0, k, 0, 0); let semente = 441; const sorte = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
      for (const [passo, raio] of [[0.034, 0.062], [0.05, 0.036]] as const) for (let y = 0; y < h; y += corpo * passo) for (let x = 0; x < w; x += corpo * passo) { const ax = x + (sorte() - 0.5) * corpo * 0.03, ay = y + (sorte() - 0.5) * corpo * 0.03; if (!px[(Math.round(Math.min(h - 1, Math.max(0, ay))) * m.width + Math.round(Math.min(w - 1, Math.max(0, ax)))) * 4 + 3]) continue; const r = corpo * raio * (0.7 + sorte() * 0.6); g.drawImage(sprite, ax - r, ay - r, r * 2, r * 2); }
    };
    const ro = new ResizeObserver(cobrir); void document.fonts.ready.then(() => { if (vivo) ro.observe(t); }); return () => { vivo = false; ro.disconnect(); };
  }, [animated, n]);
  return (
    <p className="numero" ref={caixa} aria-hidden="true"><span className="numero-tinta" ref={tinta}>{n}<i ref={base} /></span><span className="numero-espuma"><canvas ref={tela} width={0} height={0} /></span>
      <img className="numero-navalha" src="/cena/ferramentas/navalha.webp?v=1" alt="" width={900} height={900} loading="lazy" decoding="async" /></p>
  );
}