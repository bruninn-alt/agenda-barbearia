// Cenário autoral da entrada. Unidades em metros. A rua fica em +z, o salão em -z, o vidro em z = 0.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { checker, pavement, plaster, rng, streetEnv, stripes, woodMaps, word } from './materials.js';
import { bottle, brush, chair, clipper, comb, palette, scissors, shade, tin } from './models.js';

const mesh = (g, m, x = 0, y = 0, z = 0, r) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); if (r) o.rotation.set(...r); return o; };
// Coordenadas de textura na escala do mundo, para o reboco não esticar em paredes longas
const box = (w, h, d, m, x, y, z, r) => {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) { const ax = Math.abs(n.getX(i)) > 0.5, ay = Math.abs(n.getY(i)) > 0.5; uv.setXY(i, uv.getX(i) * (ax ? d : w) / 2.4, uv.getY(i) * (ay ? d : h) / 2.4); }
  return mesh(g, m, x, y, z, r);
};
const rbox = (w, h, d, rad, m, x, y, z, r) => mesh(new RoundedBoxGeometry(w, h, d, 5, rad), m, x, y, z, r);

export const ROOM = { half: 2.1, depth: 6.4, height: 2.95 };
export const CHAIR = new THREE.Vector3(-0.42, 0, -3.55);
export const MIRROR = { x: 1.12, y: 1.52, z: -6.3, w: 1.12, h: 1.72 };
export const EMBLEM = { x: -1.18, y: 1.36, z: 0.012, s: 0.98 };

export function build() {
  const scene = new THREE.Scene(); const M = palette();
  const out = new THREE.Group(), inn = new THREE.Group(); scene.add(out, inn);
  const black = plaster(3, [18, 20, 24], 8);
  const facade = new THREE.MeshStandardMaterial({ map: black.map, bumpMap: black.bump, bumpScale: 1.1, roughness: 0.72 });
  const graph = plaster(14, [92, 87, 82], 13);
  const wall = new THREE.MeshStandardMaterial({ map: graph.map, bumpMap: graph.bump, bumpScale: 0.6, roughness: 0.86 });
  const neigh = plaster(24, [150, 134, 120], 22);
  const metal = new THREE.MeshStandardMaterial({ color: '#1c1d1f', metalness: 0.75, roughness: 0.38 });

  // ---------- Rua ----------
  const pv = pavement();
  pv.map.repeat.set(5, 3); pv.bump.repeat.set(5, 3);
  const side = mesh(new THREE.PlaneGeometry(14, 8.4), new THREE.MeshStandardMaterial({ map: pv.map, bumpMap: pv.bump, bumpScale: 1.4, roughness: 0.93 }), 0, -0.07, 4.2, [-Math.PI / 2, 0, 0]); out.add(side);
  out.add(box(14, 2.6, 0.3, facade, 0, 5.55, -0.15), box(14, 1.75, 0.3, facade, 0, 3.4, -0.15));
  out.add(box(5.4, 2.7, 0.3, facade, -4.65, 1.2, -0.15), box(1.2, 2.7, 0.3, facade, 2.55, 1.2, -0.15));
  const nm = new THREE.MeshStandardMaterial({ map: neigh.map, bumpMap: neigh.bump, bumpScale: 1.5, roughness: 0.95 });
  out.add(box(4, 5.2, 0.34, nm, -9.3, 2.4, -0.1), box(4, 3.3, 0.34, nm, 5.16, 1.6, -0.1));
  out.add(box(10.4, 0.07, 0.42, metal, -2.1, 6.88, -0.12));
  out.add(box(4.2, 0.11, 0.34, new THREE.MeshStandardMaterial({ color: '#8e8a83', roughness: 0.8 }), 0, -0.02, 0.02));

  // Faixa superior de pequenos retângulos, com filete claro
  const tones = ['#203f60', '#d8d1c3', '#7b8086', '#203f60', '#d8d1c3', '#a42c32', '#7b8086', '#d8d1c3', '#203f60', '#7b8086', '#d8d1c3', '#a42c32'];
  tones.forEach((c, i) => out.add(rbox(0.225, 0.2, 0.05, 0.008, new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.3, clearcoat: 0.6 }), (i - 5.5) * 0.25, 3.1, 0.02)));
  out.add(box(3.06, 0.012, 0.03, M.ivory, 0, 3.235, 0.02), box(3.06, 0.012, 0.03, M.ivory, 0, 2.965, 0.02));

  // Toldo
  const cloth = new THREE.MeshStandardMaterial({ color: '#141517', roughness: 0.9, side: THREE.DoubleSide });
  const aw = new THREE.PlaneGeometry(4.5, 1.02, 90, 12); const ap = aw.attributes.position;
  for (let i = 0; i < ap.count; i++) { const x = ap.getX(i), v = (ap.getY(i) + 0.51) / 1.02; ap.setXYZ(i, x, 2.88 - (1 - v) * 0.3 - Math.sin(v * Math.PI) * 0.028 - Math.abs(Math.sin(x * 5.2)) * 0.008 * (1 - v), (1 - v) * 0.98); }
  aw.computeVertexNormals(); out.add(mesh(aw, cloth));
  const vl = new THREE.PlaneGeometry(4.5, 0.17, 160, 4); const vp = vl.attributes.position;
  for (let i = 0; i < vp.count; i++) { const x = vp.getX(i), y = vp.getY(i); vp.setXYZ(i, x, 2.495 + y, 0.98 + Math.sin(x * 13) * 0.008 * (0.085 - y) * 9); }
  vl.computeVertexNormals(); out.add(mesh(vl, cloth), box(4.5, 0.014, 0.014, M.ivory, 0, 2.425, 0.986));
  for (const x of [-2.22, 2.22]) out.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.02, 12), metal, x, 2.4, 0.49, [1.35, 0, 0]));

  // Moldura, vidro e folha da porta
  const T = 0.055, H = 2.42;
  for (const x of [-1.92, -0.52, 0.56, 1.92]) out.add(box(T, H, 0.08, metal, x, H / 2, 0));
  out.add(box(3.9, T, 0.08, metal, 0, H, 0), box(1.4, T, 0.08, metal, -1.22, 0.06, 0), box(1.4, T, 0.08, metal, 1.24, 0.06, 0));
  const glass = new THREE.MeshPhysicalMaterial({ color: '#0c1214', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.5, specularIntensity: 1, depthWrite: false, side: THREE.DoubleSide });
  const pane = mesh(new THREE.PlaneGeometry(1.35, 2.3), glass, -1.22, 1.24, 0); const pane2 = mesh(new THREE.PlaneGeometry(1.32, 2.3), glass, 1.24, 1.24, 0); out.add(pane, pane2);
  const stripeMat = new THREE.MeshStandardMaterial({ map: stripes(), roughness: 0.5, side: THREE.DoubleSide });
  out.add(mesh(new THREE.PlaneGeometry(1.35, 0.2), stripeMat, -1.22, 1.36, 0.004));

  const leaf = new THREE.Group(); leaf.position.set(-0.49, 0, -0.03); leaf.rotation.y = 1.72;
  for (const [w, h, x, y] of [[0.05, 2.34, 0.025, 1.19], [0.05, 2.34, 0.975, 1.19], [1, 0.05, 0.5, 2.34], [1, 0.09, 0.5, 0.07]]) leaf.add(box(w, h, 0.045, metal, x, y, 0));
  leaf.add(mesh(new THREE.PlaneGeometry(0.9, 2.2), glass, 0.5, 1.2, 0));
  const st2 = stripeMat.clone(); st2.map = stripeMat.map.clone(); st2.map.repeat.set(0.68, 1); leaf.add(mesh(new THREE.PlaneGeometry(0.9, 0.2), st2, 0.5, 1.36, 0.003));
  leaf.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 20), M.brass, 0.9, 1.06, 0.06), mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 20), M.brass, 0.9, 1.06, -0.06)); inn.add(leaf);

  // Madeira à direita, como na foto da ficha
  for (let i = 0; i < 9; i++) { const w = woodMaps(40 + (i % 3), [176, 134, 92], [116, 80, 52], [0.5, 1]); inn.add(rbox(0.62, 0.115, 0.035, 0.006, new THREE.MeshStandardMaterial({ map: w.map, bumpMap: w.bump, roughness: 0.66, bumpScale: 0.5 }), 1.5, 0.16 + i * 0.128, -0.16)); }
  for (const x of [1.24, 1.77]) inn.add(rbox(0.05, 1.2, 0.05, 0.006, M.wood, x, 0.64, -0.2));

  // ---------- Salão ----------
  const ch = checker(8, 96); ch.map.repeat.set(2.1, 3.2); ch.rough.repeat.set(2.1, 3.2);
  ch.map.offset.set(-0.05, 0); ch.rough.offset.set(-0.05, 0);
  const floorMat = new THREE.MeshStandardMaterial({ map: ch.map, roughnessMap: ch.rough, roughness: 1 });
  const floor = mesh(new THREE.PlaneGeometry(ROOM.half * 2, ROOM.depth), floorMat, 0, 0.035, -ROOM.depth / 2, [-Math.PI / 2, 0, 0]); inn.add(floor);
  const { half, depth, height } = ROOM;
  inn.add(box(0.3, height + 0.6, depth, wall, -half - 0.15, height / 2, -depth / 2 - 0.02), box(0.3, height + 0.6, depth, wall, half + 0.15, height / 2, -depth / 2 - 0.02), box(half * 2 + 0.6, height + 0.6, 0.3, wall, 0, height / 2, -depth - 0.15));
  inn.add(box(half * 2 + 0.6, 0.3, depth + 0.3, new THREE.MeshStandardMaterial({ color: '#2b2927', roughness: 0.95 }), 0, height + 0.15, -depth / 2 - 0.17));
  // Rodateto e cantoneiras
  for (const x of [-half + 0.02, half - 0.02]) inn.add(box(0.05, 0.05, depth - 0.34, metal, x, height - 0.02, -depth / 2 - 0.17), box(0.05, height, 0.05, metal, x, height / 2, -depth + 0.02));
  inn.add(box(half * 2, 0.05, 0.05, metal, 0, height - 0.02, -depth + 0.02), box(half * 2, 0.07, 0.03, metal, 0, 0.06, -depth + 0.05), box(0.03, 0.07, depth, metal, half - 0.05, 0.06, -depth / 2));
  // Forro inferior em madeira ripada, dos dois lados e no fundo
  const slat = new RoundedBoxGeometry(0.052, 1.06, 0.022, 3, 0.005);
  const slats = (n, place) => { const im = new THREE.InstancedMesh(slat, M.wood, n); const o = new THREE.Object3D(); for (let i = 0; i < n; i++) { o.rotation.set(0, 0, 0); place(o, i); o.updateMatrix(); im.setMatrixAt(i, o.matrix); } inn.add(im); };
  slats(66, (o, i) => { o.position.set(-half + (i + 0.5) * (half * 2 / 66), 0.57, -depth + 0.016); });
  slats(96, (o, i) => { o.position.set(half - 0.016, 0.57, -0.35 - i * 0.0628); o.rotation.y = Math.PI / 2; });
  inn.add(rbox(half * 2, 0.035, 0.05, 0.008, M.wood, 0, 1.115, -depth + 0.025), rbox(0.05, 0.035, depth - 0.3, 0.008, M.wood, half - 0.025, 1.115, -depth / 2 - 0.12));

  // Bancada lateral esquerda
  inn.add(rbox(0.46, 0.05, 4.1, 0.012, M.wood, -half + 0.23, 0.9, -3.55), rbox(0.42, 0.62, 4.0, 0.01, new THREE.MeshStandardMaterial({ color: '#232425', roughness: 0.6 }), -half + 0.21, 0.55, -3.55));
  for (let i = 0; i < 5; i++) inn.add(rbox(0.02, 0.014, 0.3, 0.005, M.brass, -half + 0.432, 0.74, -1.95 - i * 0.8), box(0.004, 0.6, 0.006, M.black, -half + 0.421, 0.55, -1.55 - i * 0.8));
  const sideMirror = new THREE.MeshStandardMaterial({ color: '#c9ccca', metalness: 1, roughness: 0.05 });
  for (const z of [-2.35, -4.75]) { inn.add(rbox(0.02, 1.16, 0.88, 0.008, M.brass, -half + 0.012, 1.72, z), rbox(0.014, 1.12, 0.84, 0.006, sideMirror, -half + 0.02, 1.72, z)); }
  const put = (o, s, x, y, z, ry = 0, rx = 0) => { o.scale.setScalar(s); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); inn.add(o); };
  put(bottle(M), 0.15, -1.93, 1.037, -1.95); put(bottle(M, M.black), 0.15, -1.8, 1.037, -2.12, 0.8); put(tin(M), 0.09, -1.86, 0.944, -2.4, 0.3); put(brush(M), 0.11, -1.9, 1.01, -2.75); put(bottle(M), 0.16, -1.92, 1.045, -4.4, 1); put(bottle(M, M.black), 0.13, -1.8, 1.022, -4.62, 2.2);
  put(clipper(M), 0.105, -1.78, 0.945, -3.05, 0.5, -Math.PI / 2); put(comb(M), 0.1, -1.76, 0.93, -3.45, 0.9, -Math.PI / 2); put(scissors(M, 0.24), 0.11, -1.8, 0.932, -3.8, 0.4, -Math.PI / 2);

  // Banco de espera em couro
  inn.add(rbox(0.46, 0.11, 1.9, 0.045, M.leather, half - 0.3, 0.44, -2.3), rbox(0.42, 0.05, 1.86, 0.01, M.wood, half - 0.3, 0.36, -2.3));
  for (const z of [-1.5, -3.1]) for (const x of [half - 0.46, half - 0.14]) inn.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.33, 14), metal, x, 0.19, z));

  // Espelho do fundo e bancada
  const m = MIRROR;
  inn.add(rbox(m.w + 0.06, m.h + 0.06, 0.03, 0.014, M.brass, m.x, m.y + 0.35, m.z - 0.05));
  const mirrorMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const mirror = mesh(new THREE.PlaneGeometry(m.w, m.h), mirrorMat, m.x, m.y + 0.35, m.z - 0.03); inn.add(mirror);
  inn.add(rbox(1.75, 0.05, 0.42, 0.012, M.wood, m.x, 0.92, -depth + 0.22), rbox(1.68, 0.5, 0.36, 0.01, new THREE.MeshStandardMaterial({ color: '#232425', roughness: 0.6 }), m.x, 0.64, -depth + 0.2));
  put(brush(M), 0.12, 0.5, 1.04, -6.12); put(bottle(M), 0.17, 1.72, 1.073, -6.16, 0.4); put(tin(M), 0.085, 1.56, 0.962, -6.06);

  // Luminária sobre a cadeira
  const lampMat = new THREE.MeshStandardMaterial({ color: '#1a1a1b', metalness: 0.5, roughness: 0.42, side: THREE.DoubleSide });
  const lampIn = new THREE.MeshStandardMaterial({ color: '#f1c78e', emissive: '#ffb869', emissiveIntensity: 1.5, roughness: 0.6, side: THREE.BackSide });
  const lp = [[0.03, 0.2], [0.06, 0.18], [0.16, 0.12], [0.27, 0.0]].map(([a, b]) => new THREE.Vector2(a, b));
  const lamp = new THREE.Group(); lamp.position.set(CHAIR.x, 2.3, CHAIR.z + 0.05);
  lamp.add(mesh(new THREE.LatheGeometry(lp, 72), lampMat), mesh(new THREE.LatheGeometry(lp.map((v) => new THREE.Vector2(v.x * 0.97, v.y - 0.006)), 72), lampIn), mesh(new THREE.TorusGeometry(0.27, 0.006, 10, 72), M.brass, 0, 0, 0, [Math.PI / 2, 0, 0]));
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a0').multiplyScalar(7) }); lamp.add(mesh(new THREE.SphereGeometry(0.045, 24, 16), bulbMat, 0, 0.055, 0), mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.5, 8), M.black, 0, 0.42, 0)); inn.add(lamp);

  // Letreiro em dois planos atrás da cadeira
  const linha1 = word('Casa', 300), linha2 = word('Modelo', 800);
  const text = (w) => new THREE.MeshStandardMaterial({ map: w.map, transparent: true, roughness: 0.9, emissive: '#f1eadc', emissiveMap: w.map, emissiveIntensity: 0.16, depthWrite: false });
  const L1 = mesh(new THREE.PlaneGeometry(0.98 * linha1.aspect, 0.98), text(linha1), -1.16, 1.7, -4.55), L2 = mesh(new THREE.PlaneGeometry(0.8 * linha2.aspect, 0.8), text(linha2), 0.5, 1.16, -5.1); inn.add(L1, L2);

  shade(out); shade(inn);
  [pane, pane2, lamp, L1, L2, mirror].forEach((o) => o.traverse((k) => { k.castShadow = false; }));
  leaf.children[4].castShadow = false; lamp.traverse((k) => { k.receiveShadow = false; });
  const seat = chair(M); seat.position.copy(CHAIR).setY(0.035); seat.rotation.y = 0.42; scene.add(seat);

  // Folhagem fora de quadro: quebra o sol sobre a fachada
  const lr = rng(6); const leaves = new THREE.InstancedMesh(new THREE.CircleGeometry(0.075, 7), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 900); const o = new THREE.Object3D();
  for (let i = 0; i < 900; i++) { const c = Math.floor(lr() * 9); const cr = rng(c + 50); o.position.set(-6.4 + cr() * 3.4 + (lr() - 0.5) * 1.1, 4.7 + cr() * 2.3 + (lr() - 0.5) * 0.9, 7.8 + cr() * 1.6 + (lr() - 0.5)); o.rotation.set(lr() * 3, lr() * 3, lr() * 3); o.scale.setScalar(0.6 + lr()); o.updateMatrix(); leaves.setMatrixAt(i, o.matrix); }
  leaves.castShadow = true; leaves.layers.set(3); out.add(leaves);

  return { scene, M, floor, floorMat, mirror, mirrorMat, seat, lamp, L1, L2, glass, bulbMat, lampIn, street: streetEnv(), out, inn, sideMirror };
}

// ---------- Câmera ----------
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
function spline(keys, t) {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, p0] = keys[i], [t1, p1] = keys[i + 1]; const pm = keys[i - 1] ?? keys[i], pn = keys[i + 2] ?? keys[i + 1];
  const u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0))), d = t1 - t0;
  return p0.map((v, k) => {
    const m0 = i === 0 ? 0 : (p1[k] - pm[1][k]) / (t1 - pm[0]) * d, m1 = i + 2 >= keys.length ? 0 : (pn[1][k] - v) / (pn[0] - t0) * d;
    const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1[k] + (u3 - u2) * m1;
  });
}
// [t, [posX, posY, posZ, alvoX, alvoY, alvoZ, fov vertical, deslocamento de lente]]
export const PATH = {
  desktop: [
    [0, [0.02, 1.55, 8.1, 0.02, 1.55, 0, 33.5, 0.17, 0.37]],
    [0.12, [0.02, 1.55, 7.75, 0.02, 1.55, 0, 33.5, 0.165, 0.37]],
    [0.43, [0.03, 1.55, 1.35, 0.0, 1.5, -4, 40, 0.04, 0]],
    [0.52, [0.02, 1.54, -0.1, -0.12, 1.4, -4, 43, 0, 0]],
    [0.62, [0.06, 1.5, -1.1, -0.38, 1.2, -3.8, 42, 0, 0]],
    [0.74, [0.34, 1.42, -1.42, -0.32, 1.08, -3.7, 39, 0, 0]],
    [0.84, [0.74, 1.42, -1.72, -0.02, 1.16, -4.1, 38, 0, 0]],
    [0.92, [1.0, 1.6, -3.3, 1.02, 1.66, -6.3, 40, 0, 0]],
    [1, [1.12, 1.84, -5.45, 1.12, 1.87, -6.3, 42, 0, 0]],
  ],
  mobile: [
    [0, [0.02, 1.55, 6.7, 0.02, 1.55, 0, 52, 0.2]],
    [0.12, [0.02, 1.55, 6.4, 0.02, 1.55, 0, 52, 0.195]],
    [0.43, [0.03, 1.55, 1.2, 0.0, 1.5, -4, 58, 0.05]],
    [0.52, [0.02, 1.52, -0.1, -0.2, 1.35, -4, 60, 0]],
    [0.62, [-0.1, 1.46, -0.85, -0.42, 1.2, -3.8, 58, 0]],
    [0.74, [0.05, 1.38, -1.05, -0.42, 1.14, -3.7, 54, 0]],
    [0.84, [0.5, 1.4, -1.5, -0.2, 1.2, -4.1, 54, 0]],
    [0.92, [1.0, 1.6, -3.4, 1.08, 1.7, -6.3, 56, 0]],
    [1, [1.12, 1.84, -5.35, 1.12, 1.87, -6.3, 58, 0]],
  ],
};
export function pose(camera, kind, t) {
  const k = spline(PATH[kind], t);
  camera.position.set(k[0], k[1], k[2]); camera.fov = k[6]; camera.up.set(0, 1, 0); camera.lookAt(k[3], k[4], k[5]);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  return { shift: k[7], side: k[8] ?? 0, exposure: lerp(1.3, 1.7, smooth(0.36, 0.62, t)), ivory: smooth(0.945, 1, t), glow: smooth(0.86, 0.98, t), focus: Math.hypot(k[0] - k[3], k[1] - k[4], k[2] - k[5]), inside: smooth(0.4, 0.58, t), letters: smooth(0.46, 0.6, t) * (1 - smooth(0.83, 0.9, t)) };
}
