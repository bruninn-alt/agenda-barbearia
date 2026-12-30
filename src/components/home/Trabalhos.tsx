'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { useGalleryFilter } from '@/hooks/useGalleryFilter';
import { useMotionPreferences } from '@/hooks/useMotionPreferences';
import { useSectionProgress } from '@/hooks/useSectionProgress';
import type { PageContent } from '@/lib/content';

type Photo = PageContent['gallery'][number];
const set = (id: string) => `/midia/${id}/480 480w, /midia/${id}/960 960w, /midia/${id}/1600 1600w`;
 
export function Trabalhos({ photos }: { photos: Photo[] }) {
  const { category, setCategory, categories, list } = useGalleryFilter(photos); const { animated } = useMotionPreferences();
  const strips = useRef<HTMLDivElement>(null), grid = useRef<HTMLUListElement>(null), box = useRef<HTMLDialogElement>(null); const before = useRef(new Map<string, DOMRect>()); const drag = useRef(0);
  const [open, setOpen] = useState<number | null>(null); useSectionProgress(strips, animated);
  const filter = (c: string | null) => { before.current.clear(); grid.current?.querySelectorAll<HTMLElement>('[data-id]').forEach((e) => before.current.set(e.dataset.id!, e.getBoundingClientRect())); setCategory(c); };
  // FLIP: mede antes e depois, anima só transform e opacidade.
  useLayoutEffect(() => {
    if (!animated || !before.current.size) return;
    grid.current?.querySelectorAll<HTMLElement>('[data-id]').forEach((e) => { const a = before.current.get(e.dataset.id!), b = e.getBoundingClientRect(); e.animate(a ? [{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }] : [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.7,.2,1)' }); });
    before.current.clear();
  }, [category, animated]);
  const show = (i: number) => { setOpen(i); if (!box.current?.open) box.current?.showModal(); }; const step = (n: number) => setOpen((o) => (o === null ? o : (o + n + list.length) % list.length));
  const now = open === null ? null : list[open]; const cols = [0, 1, 2].map((c) => photos.filter((_, i) => i % 3 === c)); const tapes = photos.length >= 6;
  return (
    <section id="trabalhos" className="trabalhos" aria-labelledby="t-trabalhos">
      <div className="grade trabalhos-topo"><h2 id="t-trabalhos">Trabalhos</h2>{photos.some((p) => p.example) && <p className="credito">Imagens de demonstração. Serão trocadas por fotos da casa.</p>}</div>
      {tapes && <div className="fitas" ref={strips} aria-hidden="true">{cols.map((c, i) => <div key={i} className="fita">{[...c, ...c].map((p, j) => <img key={j} src={`/midia/${p.mediaId}/480`} alt="" loading="lazy" decoding="async" />)}</div>)}</div>}
      <div className="grade">
        {categories.length > 1 && <div className="filtros" role="group" aria-label="Filtrar fotos"><button type="button" aria-pressed={!category} onClick={() => filter(null)}>Tudo <span className="num">{photos.length}</span></button>{categories.map((c) => <button key={c.name} type="button" aria-pressed={category === c.name} onClick={() => filter(c.name)}>{c.name} <span className="num">{c.count}</span></button>)}</div>}
        <p className="so-leitor" role="status">{list.length} {list.length === 1 ? 'foto' : 'fotos'}</p>
        <ul className="galeria" ref={grid}>{list.map((p, i) => <li key={p.mediaId} data-id={p.mediaId}><button type="button" onClick={() => show(i)} aria-label={`Ampliar: ${p.alt}`}><img src={`/midia/${p.mediaId}/480`} srcSet={set(p.mediaId)} sizes="(min-width: 960px) 30vw, 46vw" alt={p.alt} loading="lazy" decoding="async" /></button></li>)}</ul>
      </div>
      <dialog className="ampliar" ref={box} aria-label="Foto ampliada" onClose={() => setOpen(null)} onClick={(e) => { if (e.target === box.current) box.current?.close(); }} onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }}
        onPointerDown={(e) => { drag.current = e.clientX; }} onPointerUp={(e) => { const d = e.clientX - drag.current; if (e.pointerType !== 'mouse' && Math.abs(d) > 60) step(d < 0 ? 1 : -1); }}>
        {now && <figure><img src={`/midia/${now.mediaId}/960`} srcSet={set(now.mediaId)} sizes="100vw" alt={now.alt} draggable={false} /><figcaption>{now.caption || now.alt}{now.example && ' · demonstração'} <span className="num">{open! + 1} de {list.length}</span></figcaption></figure>}
        <div className="ampliar-acoes"><button type="button" className="bt-icone" onClick={() => step(-1)} aria-label="Foto anterior">←</button><button type="button" className="bt-icone" onClick={() => step(1)} aria-label="Próxima foto">→</button><button type="button" className="bt-icone" onClick={() => box.current?.close()} aria-label="Fechar">✕</button></div>
      </dialog>
    </section>
  );
}