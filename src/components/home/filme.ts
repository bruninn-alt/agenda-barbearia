import desktop from './cena-desktop.json';
import mobile from './cena-mobile.json';

export type Quad = [number, number][]; export type Kind = 'desktop' | 'mobile';
type Meta = { frames: number; width: number; height: number; quads: (Quad | null)[] };
const META = { desktop, mobile } as unknown as Record<Kind, Meta>;
export const SCENE_VERSION = 2;
export const frameUrl = (k: Kind, i: number) => `/cena/${k}/${String(i).padStart(3, '0')}.webp?v=${SCENE_VERSION}`;
export const sceneKind = (): Kind => (matchMedia('(orientation: portrait)').matches ? 'mobile' : 'desktop');

const mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
/** Ponto focal como em object-position. No começo a loja fica à direita do texto; depois a cadeira centraliza. */
export const focus = (k: Kind, p: number): [number, number] => (k === 'mobile' ? [mix(0.06, 0.5, p / 0.3), mix(0.62, 0.5, p / 0.4)] : [mix(0.86, 0.5, p / 0.45), mix(0.7, 0.5, p / 0.4)]);

/** Cobre a área com max(largura/fonte, altura/fonte), com deslocamento limitado ao ponto focal. */
function cover(k: Kind, p: number, w: number, h: number, scale = 1) { const m = META[k]; const s = Math.max(w / m.width, h / m.height) * scale; const [fx, fy] = focus(k, Math.round(p * (m.frames - 1)) / (m.frames - 1)); const W = m.width * s, H = m.height * s; return { W, H, x: (w * scale - W) * fx, y: (h * scale - H) * fy }; }
export function quadAt(k: Kind, p: number, w: number, h: number): Quad | null { const q = META[k].quads[Math.round(p * (META[k].frames - 1))]; if (!q) return null; const b = cover(k, p, w, h); return q.map(([x, y]) => [b.x + x * b.W, b.y + y * b.H]); }

const KEEP = 18; const PARALLEL = 4;
/** Sequência em canvas: baixa do geral para o detalhe, decodifica só perto do ponto atual e solta o resto. */
export class Filme {
  readonly meta: Meta; private blobs = new Map<number, Blob>(); private maps = new Map<number, ImageBitmap>(); private decoding = new Set<number>(); private queue: number[]; private active = 0; private failures = 0;
  private abort = new AbortController(); private running = false; private p = 0; private dir = 1; private w = 0; private h = 0; private slow = 1; private samples: number[] = []; private drawn = -1; private last = 0; private dead = false;
  private readonly g: CanvasRenderingContext2D | null;
  constructor(private readonly canvas: HTMLCanvasElement, readonly kind: Kind, private readonly onFirst: () => void) {
    this.meta = META[kind]; this.g = canvas.getContext('2d', { alpha: false });
    const seen = new Set<number>(); this.queue = []; for (const step of [12, 6, 3, 1]) for (let i = 0; i < this.meta.frames; i += step) if (!seen.has(i)) { seen.add(i); this.queue.push(i); }
  }
  /** Pausa e retoma sem perder o que já veio. */
  play(on: boolean) { if (this.dead || on === this.running) return; this.running = on; if (on) { this.abort = new AbortController(); this.pump(); } else this.abort.abort(); }
  private pump() {
    while (this.running && this.active < PARALLEL && this.queue.length) {
      // Entre os que faltam no mesmo nível, o mais próximo do ponto atual vem primeiro.
      const f = this.p * (this.meta.frames - 1); const slice = this.queue.slice(0, 8); const i = slice.reduce((a, b) => (Math.abs(b - f) < Math.abs(a - f) ? b : a)); this.queue.splice(this.queue.indexOf(i), 1); this.active++;
      fetch(frameUrl(this.kind, i), { signal: this.abort.signal, priority: 'low' } as RequestInit).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); }).then((b) => { this.blobs.set(i, b); this.want(); }, () => { if (this.dead) return; if (!this.abort.signal.aborted) this.failures++; if (this.failures < 6) this.queue.push(i); })
        .finally(() => { this.active--; if (!this.dead) this.pump(); });
    }
  }
  private want() {
    const f = Math.round(this.p * (this.meta.frames - 1)); const list = [f]; for (let k = 1; k <= 6; k++) list.push(f + this.dir * k); for (let k = 1; k <= 3; k++) list.push(f - this.dir * k);
    // Se o quadro exato ainda não chegou, o vizinho disponível mais próximo serve.
    let near = -1; for (const i of this.blobs.keys()) if (near < 0 || Math.abs(i - f) < Math.abs(near - f)) near = i; if (near >= 0) list.unshift(near);
    for (const i of list) {
      if (this.decoding.size >= 3) break; const b = this.blobs.get(i); if (!b || this.maps.has(i) || this.decoding.has(i)) continue;
      this.decoding.add(i);
      createImageBitmap(b).then((m) => { this.decoding.delete(i); if (this.dead) { m.close(); return; } this.maps.set(i, m); this.trim(); this.draw(); this.want(); }, () => { this.decoding.delete(i); this.blobs.delete(i); });
    }
  }
  private trim() { const f = this.p * (this.meta.frames - 1); while (this.maps.size > KEEP) { let far = -1; for (const i of this.maps.keys()) if (far < 0 || Math.abs(i - f) > Math.abs(far - f)) far = i; this.maps.get(far)!.close(); this.maps.delete(far); } }
  resize(w: number, h: number) {
    this.w = w; this.h = h; const cover = Math.max(w / this.meta.width, h / this.meta.height);
    // Acima da resolução da fonte não há detalhe a ganhar, só custo.
    const scale = Math.max(0.6, Math.min(devicePixelRatio || 1, 2, 1 / cover)) * this.slow; const cw = Math.round(w * scale), ch = Math.round(h * scale);
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; this.drawn = -1; } this.draw();
  }
  /** Ritmo real entre passos de rolagem. Aparelho que não acompanha recebe um canvas menor. */
  private pace() { const n = performance.now(), d = n - this.last; this.last = n; if (d > 80) return; this.samples.push(d); if (this.samples.length < 30) return; const late = this.samples.filter((x) => x > 25).length; this.samples = []; if (late > 4 && this.slow > 0.5) { this.slow *= 0.75; this.resize(this.w, this.h); } }
  seek(p: number) { this.pace(); if (p !== this.p) this.dir = p > this.p ? 1 : -1; this.p = p; this.want(); this.draw(); }
  private box(k = 1) { return cover(this.kind, this.p, this.w, this.h, k); }
  private draw() {
    if (!this.g || !this.w) return; const f = this.p * (this.meta.frames - 1); let best = -1; for (const i of this.maps.keys()) if (best < 0 || Math.abs(i - f) < Math.abs(best - f)) best = i;
    if (best < 0 || Math.abs(best - f) > 14) return;
    const key = best * 1000 + Math.round(f); if (key === this.drawn) return; // só redesenha quando o quadro muda
    const first = this.drawn < 0; this.drawn = key; const b = this.box(this.canvas.width / this.w);
    this.g.drawImage(this.maps.get(best)!, b.x, b.y, b.W, b.H); if (first) this.onFirst();
  }
  /** Cantos do espaço do emblema em pixels do palco, no ponto atual. */
  quad() { return quadAt(this.kind, this.p, this.w, this.h); }
  destroy() { this.dead = true; this.running = false; this.abort.abort(); for (const m of this.maps.values()) m.close(); this.maps.clear(); this.blobs.clear(); this.queue = []; }
}

/** matrix3d que leva um retângulo w×h aos quatro cantos dados (homografia). */
export function toQuad(w: number, h: number, q: Quad) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q as [[number, number], [number, number], [number, number], [number, number]];
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3; const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / det, i = (dx1 * sy - sx * dy1) / det; const a = x1 - x0 + g * x1, b = x3 - x0 + i * x3, d = y1 - y0 + g * y1, e = y3 - y0 + i * y3;
  return `matrix3d(${[a / w, d / w, 0, g / w, b / h, e / h, 0, i / h, 0, 0, 1, 0, x0, y0, 0, 1].map((n) => n.toFixed(8)).join(',')})`;
}