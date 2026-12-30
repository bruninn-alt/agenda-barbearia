// Texturas procedurais. Nada aqui vem de banco de imagens ou do acervo de referência.
import * as THREE from 'three';

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function valueNoise(seed, size = 256) {
  const r = rng(seed);
  const g = new Float32Array(size * size).map(() => r());
  const at = (x, y) => g[((y % size) + size) % size * size + (((x % size) + size) % size)];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
}
const fbm = (n, x, y, oct = 4) => {
  let a = 0.5, s = 0, t = 0;
  for (let i = 0; i < oct; i++) { s += a * n(x, y); t += a; x *= 2.03; y *= 2.03; a *= 0.5; }
  return s / t;
};

function paint(w, h, fn, { srgb = true, repeat = [1, 1] } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); const im = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fn(x, y); const i = (y * w + x) * 4;
    im.data[i] = r; im.data[i + 1] = g; im.data[i + 2] = b; im.data[i + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat);
  t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];


export function woodMaps(seed, light = [150, 98, 60], dark = [74, 41, 24], repeat = [1, 1]) {
  const n = valueNoise(seed), m = valueNoise(seed + 9);
  const grain = (x, y) => {
    const warp = fbm(n, x * 0.012, y * 0.004, 3) * 9;
    const rings = Math.sin((x * 0.07 + warp) * 2.1) * 0.5 + 0.5;
    const fine = fbm(m, x * 0.55, y * 0.012, 3);
    return Math.min(1, Math.max(0, rings * 0.42 + fine * 0.62));
  };
  const map = paint(256, 512, (x, y) => mix3(dark, light, grain(x * 2, y * 2)), { repeat });
  const bump = paint(256, 512, (x, y) => { const v = grain(x * 2, y * 2) * 255; return [v, v, v]; }, { srgb: false, repeat });
  return { map, bump };
}

export function plaster(seed, base = [38, 39, 40], amp = 10, repeat = [1, 1]) {
  const n = valueNoise(seed);
  const f = (x, y) => fbm(n, x * 0.03, y * 0.03, 5);
  return {
    map: paint(512, 512, (x, y) => { const v = (f(x, y) - 0.5) * 2 * amp; return base.map((c) => Math.max(0, Math.min(255, c + v))); }, { repeat }),
    bump: paint(512, 512, (x, y) => { const v = fbm(n, x * 0.16, y * 0.16, 4) * 255; return [v, v, v]; }, { srgb: false, repeat }),
  };
}

export function leatherBump(seed = 5, repeat = [3, 3]) {
  const n = valueNoise(seed);
  return paint(512, 512, (x, y) => {
    const a = Math.abs(fbm(n, x * 0.11, y * 0.11, 3) - 0.5) * 2;
    const b = Math.abs(n(x * 0.24, y * 0.24) - 0.5) * 2;
    const v = Math.min(255, (Math.pow(a, 0.5) * 0.6 + Math.pow(b, 0.6) * 0.4) * 255);
    return [v, v, v];
  }, { srgb: false, repeat });
}

// Xadrez em ladrilho. A junta central coincide com o eixo x = 0 da entrada.
export function checker(tiles = 8, px = 96) {
  const n = valueNoise(77), r = rng(4); const S = tiles * px;
  const tone = Array.from({ length: tiles * tiles }, () => r());
  const cell = (x, y) => {
    const i = Math.floor(x / px), j = Math.floor(y / px), fx = x % px, fy = y % px;
    const d = Math.min(fx, fy, px - fx, px - fy);
    return { i, j, d, t: tone[j * tiles + i] };
  };
  const map = paint(S, S, (x, y) => {
    const { i, j, d, t } = cell(x, y);
    if (d < 1.2) return [58, 55, 51];
    const vein = fbm(n, x * 0.02, y * 0.02, 4);
    const white = (i + j) % 2 === 0;
    const base = white ? [221, 215, 203] : [24, 24, 26];
    const k = white ? (vein - 0.5) * 34 + (t - 0.5) * 12 : (vein - 0.5) * 14 + (t - 0.5) * 6;
    return base.map((c) => Math.max(0, Math.min(255, c + k)));
  });
  const rough = paint(S, S, (x, y) => {
    const { d, t } = cell(x, y);
    const v = d < 1.4 ? 235 : 62 + fbm(n, x * 0.05, y * 0.05, 3) * 70 + t * 18;
    return [v, v, v];
  }, { srgb: false });
  return { map, rough };
}

export function pavement() {
  const n = valueNoise(31), m = valueNoise(12); const S = 1024;
  const joint = (x, y) => Math.min(x % 512, 512 - (x % 512), y % 512, 512 - (y % 512));
  return {
    map: paint(S, S, (x, y) => {
      const v = fbm(n, x * 0.02, y * 0.02, 5) * 44 + m(x * 0.7, y * 0.7) * 26 + 104; const j = joint(x, y) < 3 ? 0.5 : 1;
      return [v * j, v * 0.975 * j, v * 0.94 * j];
    }),
    bump: paint(S, S, (x, y) => { const v = joint(x, y) < 3 ? 0 : 120 + m(x * 0.6, y * 0.6) * 100; return [v, v, v]; }, { srgb: false }),
  };
}

// Faixa diagonal tricolor aplicada ao vidro.
export function stripes(w = 1024, h = 160) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = '#efe9dc'; g.fillRect(0, 0, w, h);
  const step = 128;
  for (let x = -h - step; x < w + step; x += step) {
    for (const [o, color] of [[0, '#203f60'], [step / 2, '#a42c32']]) {
      g.fillStyle = color; g.beginPath();
      g.moveTo(x + o, h); g.lineTo(x + o + 36, h); g.lineTo(x + o + 36 + h * 0.8, 0); g.lineTo(x + o + h * 0.8, 0); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
}

export function word(text, weight, color = '#f1eadc', px = 420) {
  const c = document.createElement('canvas'); let g = c.getContext('2d');
  const font = `${weight} ${px}px "Manrope Variable"`;
  g.font = font; const m = g.measureText(text); const pad = px * 0.12;
  c.width = Math.ceil(m.width * 0.96 + pad * 2); c.height = Math.ceil(px * 1.18);
  g = c.getContext('2d'); g.font = font; g.letterSpacing = `${-px * 0.045}px`;
  g.fillStyle = color; g.textBaseline = 'alphabetic'; g.fillText(text, pad, px * 0.92);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  return { map: t, aspect: c.width / c.height };
}

// Entorno para reflexo do vidro e dos metais da rua: céu de fim de tarde, casario e fiação.
export function streetEnv() {
  const w = 1024, h = 512, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, h * 0.52);
  sky.addColorStop(0, '#6f8fb0'); sky.addColorStop(0.6, '#b9c0c2'); sky.addColorStop(1, '#f0cfa4');
  g.fillStyle = sky; g.fillRect(0, 0, w, h * 0.52);
  const ground = g.createLinearGradient(0, h * 0.5, 0, h); ground.addColorStop(0, '#6a635b'); ground.addColorStop(1, '#3c3935');
  g.fillStyle = ground; g.fillRect(0, h * 0.5, w, h * 0.5);
  const r = rng(9); let x = 0;
  while (x < w) {
    const bw = 40 + r() * 80, bh = 36 + r() * 74; const l = 74 + r() * 70;
    g.fillStyle = `rgb(${l * 1.06 | 0},${l * 0.96 | 0},${l * 0.86 | 0})`; g.fillRect(x, h * 0.52 - bh, bw, bh);
    g.fillStyle = 'rgba(30,32,36,.55)';
    for (let k = 0; k < 3; k++) g.fillRect(x + 8 + k * bw / 3.4, h * 0.52 - bh * 0.72, bw / 7, bh * 0.24);
    x += bw;
  }
  g.strokeStyle = 'rgba(25,25,28,.5)'; g.lineWidth = 1.4;
  for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(0, 130 + k * 12); g.quadraticCurveTo(w / 2, 168 + k * 14, w, 126 + k * 13); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; return t;
}

export function softboxEnv() {
  const w = 1024, h = 512, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const b = g.createLinearGradient(0, 0, 0, h); b.addColorStop(0, '#8b8781'); b.addColorStop(0.5, '#4a4744'); b.addColorStop(1, '#1d1c1b');
  g.fillStyle = b; g.fillRect(0, 0, w, h);
  g.filter = 'blur(6px)';
  g.fillStyle = '#fff7ea'; g.fillRect(150, 60, 170, 190); g.fillRect(610, 90, 70, 260);
  g.fillStyle = '#ffd9a8'; g.fillRect(850, 120, 110, 120);
  g.fillStyle = '#0c0c0d'; g.fillRect(360, 140, 60, 300); g.fillRect(720, 60, 40, 380);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; return t;
}
