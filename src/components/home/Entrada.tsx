'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { useEntranceProgress } from '@/hooks/useEntranceProgress';
import { useMotionPreferences } from '@/hooks/useMotionPreferences';
import { useSceneMedia } from '@/hooks/useSceneMedia';
import type { PageContent } from '@/lib/content';
import { frameUrl, quadAt, sceneKind, toQuad } from './filme';

type Props = { content: PageContent; proximo: ReactNode; children: ReactNode };
const span = (p: number, a: number, b: number) => Math.min(1, Math.max(0, (p - a) / (b - a)));

/** Da calçada à cadeira. O palco é local e grudado: a página continua rolando livre por baixo. */
export function Entrada({ content, proximo, children }: Props) {
  const wrap = useRef<HTMLDivElement>(null), run = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), emblem = useRef<HTMLDivElement>(null);
  const cover = content.hero.mode === 'imagem' ? content.hero.cover : null;
  const { animated, setAnimated } = useMotionPreferences(); const on = animated && !cover;
  const media = useSceneMedia(stage, canvas, on);
  const place = useCallback((p: number) => {
    const el = emblem.current, s = stage.current; if (!el || !s) return; const q = quadAt(sceneKind(), p, s.clientWidth, s.clientHeight);
    el.style.visibility = q ? 'visible' : 'hidden'; if (q) el.style.transform = toQuad(el.offsetWidth, el.offsetHeight, q);
  }, []);
  const paint = useCallback((p: number) => {
    media.seek(p); place(p); const w = wrap.current, s = stage.current; if (!w || !s) return;
    // As variáveis ficam só em quem as usa: no contêiner, cada passo recalculava o estilo da página inteira.
    const put = (el: HTMLElement | null, k: string, n: number) => { const t = n.toFixed(4); if (el && el.style.getPropertyValue(k) !== t) el.style.setProperty(k, t); }; const v = (k: string, n: number) => put(s, k, n);
    v('--p', p); v('--sai', span(p, 0.12, 0.25)); v('--vidro', span(p, 0.4, 0.62)); v('--foco', span(p, 0.58, 0.72) - span(p, 0.8, 0.88)); v('--papel', span(p, 0.85, 0.94)); put(w.querySelector<HTMLElement>('.servicos'), '--linha', span(p, 0.93, 1));
    const root = document.documentElement, cena = p < 0.12 ? 'rua' : p < 0.9 ? 'dentro' : 'papel', fase = p > 0.25 ? 'dentro' : 'rua'; if (root.dataset.cena !== cena) root.dataset.cena = cena; if (w.dataset.fase !== fase) w.dataset.fase = fase;
  }, [media, place]);
  useEntranceProgress(run, on, paint);
  useEffect(() => {
    if (on) return; place(0); const again = () => place(0); addEventListener('resize', again);
    // Sem cena, o cabeçalho muda de tom quando a fachada sai.
    const root = document.documentElement; const io = new IntersectionObserver(([e]) => { root.dataset.cena = e!.isIntersecting ? 'rua' : 'papel'; }, { rootMargin: '-72px 0px 0px' }); if (run.current) io.observe(run.current);
    return () => { removeEventListener('resize', again); io.disconnect(); };
  }, [on, place]);
  useEffect(() => () => { delete document.documentElement.dataset.cena; }, []);
  const light = (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType !== 'mouse' || !on) return; const b = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--mx', `${((e.clientX - b.left) / b.width) * 100}%`); e.currentTarget.style.setProperty('--my', `${((e.clientY - b.top) / b.height) * 100}%`); };
  const words = content.hero.title.split(' ');
  return (
    <div className="abertura" ref={wrap} data-capa={cover ? '' : undefined}>
      <section className="entrada" ref={run} aria-label="Fachada">
        <div className="palco" ref={stage} onPointerMove={light}>
          { }
          {cover ? <img className="poster" src={`/midia/${cover.mediaId}/1600`} srcSet={`/midia/${cover.mediaId}/480 480w, /midia/${cover.mediaId}/960 960w, /midia/${cover.mediaId}/1600 1600w`} sizes="100vw" alt={cover.alt} fetchPriority="high" style={{ '--fd': `${cover.desktop.x}% ${cover.desktop.y}%`, '--fm': `${cover.mobile.x}% ${cover.mobile.y}%` } as React.CSSProperties} />
            : <picture><source media="(orientation: portrait)" srcSet={frameUrl('mobile', 0)} width={720} height={1440} /><img className="poster" src={frameUrl('desktop', 0)} width={1600} height={900} alt="Fachada escura com toldo, faixa tricolor no vidro e piso xadrez" fetchPriority="high" decoding="sync" /></picture>}
          {!cover && <canvas ref={canvas} aria-hidden="true" />}
          {!cover && <div className="emblema" ref={emblem} aria-hidden="true">{content.brand.logoId ? <img src={`/midia/${content.brand.logoId}/480`} alt="" /> : <><span>Casa</span><b>Modelo</b><small>{content.brand.second}</small></>}</div>}
          { }
          <div className="luz" aria-hidden="true" /><div className="passagem" aria-hidden="true"><i /></div><div className="papel" aria-hidden="true" />
          <div className="letreiro">
            <h1><span className="h1-leve">{words[0]}</span> <span className="h1-forte">{words[1]}</span>{words.length > 2 && <> <span className="h1-miudo">{words.slice(2).join(' ')}</span></>}</h1>
            <p className="letreiro-apoio">{content.hero.subtitle}</p>
            <div className="letreiro-acoes"><Link href="/reservar" className="bt bt-claro bt-grande">Reservar horário</Link>{proximo}</div>
            <a className="descer" href="#servicos">Conhecer o salão <span aria-hidden="true">↓</span></a>
          </div>
          <div className="palco-pe">
            {!cover && <p className="credito">Interpretação artística do interior</p>}
            {!cover && <div className="movimento">{animated && <a href="#servicos">Pular animação</a>}<button type="button" onClick={() => setAnimated(!animated)}>{animated ? 'Usar versão estática' : 'Ativar movimento'}</button></div>}
          </div>
        </div>
      </section>
      {children}
    </div>
  );
}