// Cadeira, ferramentas e objetos de bancada, modelados para este projeto.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { leatherBump, rng, woodMaps } from './materials.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const shade = (o) => { o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };
const mesh = (g, m, x = 0, y = 0, z = 0, r) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); if (r) o.rotation.set(...r); return o; };
const lathe = (pts, seg = 64) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const tube = (pts, r, seg = 60) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), false, 'catmullrom', 0.35), seg, r, 14);
const rbox = (w, h, d, r = 0.02, s = 5) => new RoundedBoxGeometry(w, h, d, s, r);

export function palette() {
  const w = woodMaps(21, [160, 116, 76], [92, 60, 38]);
  return {
    leather: new THREE.MeshPhysicalMaterial({ color: '#38190b', roughness: 0.5, bumpMap: leatherBump(), bumpScale: 0.55, clearcoat: 0.22, clearcoatRoughness: 0.42 }),
    leatherDark: new THREE.MeshPhysicalMaterial({ color: '#2a1a13', roughness: 0.52, bumpMap: leatherBump(8), bumpScale: 0.5, clearcoat: 0.15, clearcoatRoughness: 0.5 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#d9d6d0', metalness: 1, roughness: 0.16 }),
    satin: new THREE.MeshStandardMaterial({ color: '#b7b2a9', metalness: 1, roughness: 0.36 }),
    brass: new THREE.MeshStandardMaterial({ color: '#b98d55', metalness: 1, roughness: 0.3 }),
    black: new THREE.MeshPhysicalMaterial({ color: '#17181a', roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 }),
    rubber: new THREE.MeshStandardMaterial({ color: '#1b1b1c', roughness: 0.8 }),
    ivory: new THREE.MeshPhysicalMaterial({ color: '#ece4d4', roughness: 0.34, clearcoat: 0.5 }),
    wood: new THREE.MeshPhysicalMaterial({ map: w.map, bumpMap: w.bump, bumpScale: 0.35, roughness: 0.5, clearcoat: 0.18, clearcoatRoughness: 0.4 }),
    amber: new THREE.MeshPhysicalMaterial({ color: '#4a2411', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#dfe5e4', roughness: 0.06, transparent: true, opacity: 0.35, clearcoat: 1 }),
    red: new THREE.MeshStandardMaterial({ color: '#a42c32', roughness: 0.5 }),
    blue: new THREE.MeshStandardMaterial({ color: '#203f60', roughness: 0.5 }),
  };
}

// Almofada: caixa arredondada com a superfície levemente abaulada.
function cushion(w, h, d, r, puff = 0.02) {
  const g = new RoundedBoxGeometry(w, h, d, 10, r); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (w / 2), y = p.getY(i), z = p.getZ(i) / (d / 2);
    const k = Math.max(0, 1 - x * x) * Math.max(0, 1 - z * z);
    p.setY(i, y + Math.sign(y) * puff * k);
  }
  g.computeVertexNormals(); return g;
}

export function chair(M = palette()) {
  const g = new THREE.Group();
  g.add(mesh(lathe([[0, 0], [0.33, 0], [0.345, 0.012], [0.34, 0.03], [0.27, 0.05], [0.12, 0.068], [0.085, 0.09], [0.08, 0.13], [0, 0.13]], 96), M.chrome));
  g.add(mesh(lathe([[0.075, 0.1], [0.078, 0.3], [0.07, 0.31], [0.052, 0.32], [0.05, 0.47], [0.09, 0.48], [0.09, 0.5], [0, 0.5]]), M.chrome));
  g.add(mesh(lathe([[0.082, 0.16], [0.09, 0.165], [0.09, 0.27], [0.082, 0.275]]), M.black));
  g.add(mesh(tube([[0.07, 0.2, 0.02], [0.2, 0.2, 0.05], [0.31, 0.25, 0.08]], 0.011), M.chrome), mesh(new THREE.SphereGeometry(0.022, 24, 16), M.black, 0.32, 0.255, 0.083));
  g.add(mesh(rbox(0.5, 0.045, 0.48, 0.02), M.black, 0, 0.515, 0));

  const seat = new THREE.Group(); seat.position.set(0, 0.6, 0.01); seat.rotation.x = -0.045;
  seat.add(mesh(cushion(0.56, 0.13, 0.54, 0.055, 0.022), M.leather));
  seat.add(mesh(rbox(0.575, 0.03, 0.555, 0.014), M.satin, 0, -0.066, 0));
  for (let i = -2; i <= 2; i++) seat.add(mesh(new THREE.CapsuleGeometry(0.0035, 0.36, 4, 8), M.leatherDark, i * 0.095, 0.082 - Math.abs(i) * 0.0035, 0.02, [Math.PI / 2, 0, 0]));
  g.add(seat);

  const back = new THREE.Group(); back.position.set(0, 0.68, -0.27); back.rotation.x = -0.2;
  back.add(mesh(rbox(0.565, 0.62, 0.055, 0.045, 8), M.leatherDark, 0, 0.34, -0.04));
  const n = 7, cw = 0.52 / n;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * cw; const c = new THREE.CapsuleGeometry(cw * 0.53, 0.47 - Math.abs(x) * 0.12, 10, 24);
    const o = mesh(c, M.leather, x, 0.34, 0.006 + Math.abs(x) * 0.1); o.scale.z = 0.86; back.add(o);
  }
  back.add(mesh(tube([[-0.29, 0.05, -0.02], [-0.295, 0.35, -0.02], [-0.26, 0.63, -0.03], [0, 0.668, -0.035], [0.26, 0.63, -0.03], [0.295, 0.35, -0.02], [0.29, 0.05, -0.02]], 0.0095, 120), M.chrome));
  back.add(mesh(rbox(0.035, 0.2, 0.014, 0.006), M.chrome, -0.055, 0.72, -0.035), mesh(rbox(0.035, 0.2, 0.014, 0.006), M.chrome, 0.055, 0.72, -0.035));
  back.add(mesh(cushion(0.29, 0.13, 0.1, 0.045, 0.012), M.leather, 0, 0.845, 0.005));
  back.add(mesh(rbox(0.25, 0.09, 0.03, 0.014), M.satin, 0, 0.845, -0.05));
  g.add(back);

  for (const s of [-1, 1]) {
    g.add(mesh(tube([[s * 0.295, 0.55, -0.2], [s * 0.335, 0.72, -0.21], [s * 0.345, 0.835, -0.12], [s * 0.345, 0.845, 0.12], [s * 0.34, 0.78, 0.23], [s * 0.3, 0.57, 0.2]], 0.0145, 100), M.chrome));
    g.add(mesh(cushion(0.075, 0.045, 0.34, 0.02, 0.006), M.leather, s * 0.345, 0.872, -0.005));
    g.add(mesh(rbox(0.012, 0.13, 0.36, 0.005), M.satin, s * 0.298, 0.63, 0));
    // Apoio dos pés
    g.add(mesh(tube([[s * 0.2, 0.53, 0.24], [s * 0.205, 0.45, 0.33], [s * 0.2, 0.26, 0.45], [s * 0.2, 0.2, 0.52]], 0.0125), M.chrome));
  }
  g.add(mesh(rbox(0.42, 0.022, 0.2, 0.01), M.satin, 0, 0.2, 0.55, [0.28, 0, 0]));
  for (let i = -3; i <= 3; i++) g.add(mesh(rbox(0.36, 0.006, 0.01, 0.003), M.rubber, 0, 0.215 - i * 0.0072, 0.555 + i * 0.024, [0.28, 0, 0]));
  g.add(mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.4, 20), M.chrome, 0, 0.33, 0.405, [0, 0, Math.PI / 2]));
  return shade(g);
}

export function scissors(M = palette(), open = 0.2) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const b = new THREE.Group();
    const sh = new THREE.Shape(); sh.moveTo(-0.075, 0); sh.quadraticCurveTo(-0.08, 0.5, 0.0, 1.16); sh.quadraticCurveTo(0.034, 0.6, 0.05, 0); sh.quadraticCurveTo(0.03, -0.12, 0, -0.16); sh.quadraticCurveTo(-0.06, -0.1, -0.075, 0);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 4, curveSegments: 40 });
    const blade = mesh(geo, M.chrome, 0, 0, s * 0.02 - 0.01); if (s < 0) blade.scale.x = -1; if (s < 0) blade.material = M.chrome; b.add(blade);
    b.add(mesh(tube([[0, -0.06, s * 0.014], [s * -0.045, -0.34, s * 0.014], [s * -0.1, -0.62, 0.004]], 0.03), M.chrome));
    const ring = mesh(new THREE.TorusGeometry(0.135, 0.028, 20, 64), M.chrome, s * -0.165, -0.78, 0); ring.scale.set(0.86, 1.12, 1); b.add(ring);
    const pad = mesh(new THREE.TorusGeometry(0.112, 0.014, 16, 64), M.black, s * -0.165, -0.78, 0); pad.scale.set(0.86, 1.14, 1.4); b.add(pad);
    b.rotation.z = s * -open; g.add(b);
  }
  g.add(mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.09, 40), M.brass, 0, 0, 0, [Math.PI / 2, 0, 0]));
  g.add(mesh(rbox(0.055, 0.009, 0.1, 0.003), M.black, 0, 0, 0.004));
  return shade(g);
}

export function clipper(M = palette()) {
  const g = new THREE.Group();
  const body = new RoundedBoxGeometry(0.44, 1.5, 0.36, 14, 0.15); const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 0.75; const waist = 1 - 0.13 * Math.exp(-((y + 0.1) ** 2) / 0.16) + 0.05 * Math.max(0, y);
    p.setX(i, p.getX(i) * waist); p.setZ(i, p.getZ(i) * (1 - 0.12 * Math.max(0, y)) + 0.05 * y * y * 0.6);
  }
  body.computeVertexNormals(); g.add(mesh(body, M.black));
  g.add(mesh(rbox(0.455, 0.05, 0.38, 0.02), M.brass, 0, 0.43, 0.01));
  g.add(mesh(rbox(0.4, 0.2, 0.2, 0.03), M.satin, 0, 0.78, 0.05), mesh(rbox(0.44, 0.1, 0.05, 0.012), M.chrome, 0, 0.9, 0.11));
  for (let i = 0; i < 23; i++) { g.add(mesh(new THREE.ConeGeometry(0.0075, 0.075, 8), M.chrome, -0.198 + i * 0.018, 0.985, 0.115)); if (i % 2) g.add(mesh(new THREE.ConeGeometry(0.0075, 0.05, 8), M.satin, -0.198 + i * 0.018, 0.96, 0.088)); }
  g.add(mesh(rbox(0.1, 0.26, 0.03, 0.014), M.satin, 0, 0.08, 0.186), mesh(rbox(0.06, 0.075, 0.03, 0.012), M.black, 0, 0.13, 0.205));
  for (let i = 0; i < 5; i++) g.add(mesh(rbox(0.2, 0.012, 0.02, 0.005), M.rubber, 0, -0.2 - i * 0.045, 0.178));
  g.add(mesh(tube([[0.2, 0.55, 0.02], [0.27, 0.62, 0.04], [0.285, 0.78, 0.06]], 0.018), M.chrome));
  g.add(mesh(new THREE.TorusGeometry(0.055, 0.012, 14, 40), M.chrome, 0, -0.79, 0));
  return shade(g);
}

export function brush(M = palette()) {
  const g = new THREE.Group();
  g.add(mesh(lathe([[0, -0.78], [0.2, -0.78], [0.235, -0.75], [0.225, -0.66], [0.15, -0.5], [0.12, -0.36], [0.155, -0.22], [0.215, -0.1], [0.215, -0.02], [0, -0.02]], 96), M.wood));
  g.add(mesh(lathe([[0, -0.04], [0.222, -0.04], [0.226, 0], [0.222, 0.09], [0, 0.09]], 96), M.brass));
  const r = rng(3), n = 5200; const geo = new THREE.CylinderGeometry(0.0018, 0.0042, 1, 5, 4); geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.75 }); const im = new THREE.InstancedMesh(geo, mat, n);
  const o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, q = Math.sqrt(r()); const len = 0.62 + 0.13 * Math.sqrt(1 - q * q) + r() * 0.03;
    o.position.set(Math.cos(a) * q * 0.2, 0.06, Math.sin(a) * q * 0.2); o.rotation.set(0, 0, 0);
    const lean = q * 0.24 + (r() - 0.5) * 0.05; o.quaternion.setFromAxisAngle(V(Math.sin(a), 0, -Math.cos(a)), lean); o.scale.set(1, len, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    const t = r(); c.set(t < 0.25 ? '#4b3c30' : t < 0.7 ? '#b9a78d' : '#e6dcc9'); im.setColorAt(i, c);
  }
  g.add(im); return shade(g);
}

export function razor(M = palette()) {
  const g = new THREE.Group();
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0.02, 0.17); sh.lineTo(0.95, 0.19); sh.quadraticCurveTo(1.04, 0.14, 1.02, 0.02); sh.lineTo(0.08, -0.03); sh.quadraticCurveTo(0.02, -0.02, 0, 0);
  const blade = new THREE.Group(); blade.add(mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.01, bevelSegments: 4 }), M.chrome, 0.14, -0.06, -0.01));
  blade.add(mesh(tube([[0.18, 0.02, 0], [0, 0.0, 0], [-0.18, 0.06, 0]], 0.026), M.chrome)); blade.rotation.z = 0.95; g.add(blade);
  for (const s of [-1, 1]) {
    const h = new THREE.Shape(); h.moveTo(-0.06, 0.07); h.quadraticCurveTo(0.6, 0.16, 1.24, -0.02); h.quadraticCurveTo(1.32, -0.09, 1.24, -0.14); h.quadraticCurveTo(0.6, -0.02, -0.06, -0.07); h.quadraticCurveTo(-0.12, 0, -0.06, 0.07);
    g.add(mesh(new THREE.ExtrudeGeometry(h, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 5, curveSegments: 40 }), M.wood, 0, 0, s * 0.045 - 0.011));
  }
  g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.15, 30), M.brass, 0, 0, 0, [Math.PI / 2, 0, 0]), mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.15, 30), M.brass, 1.2, -0.08, 0, [Math.PI / 2, 0, 0]));
  g.position.set(-0.55, -0.3, 0); const w = new THREE.Group(); w.add(g); return shade(w);
}

export function comb(M = palette()) {
  const g = new THREE.Group(); g.add(mesh(rbox(1.7, 0.13, 0.055, 0.025), M.black, 0, 0.12, 0));
  for (let i = 0; i < 62; i++) { const fine = i > 28; if (!fine && i % 2) continue; g.add(mesh(rbox(fine ? 0.011 : 0.02, 0.27, 0.03, 0.005, 2), M.black, -0.8 + i * 0.0262, -0.05, 0)); }
  g.add(mesh(rbox(0.05, 0.32, 0.05, 0.02), M.black, -0.84, -0.02, 0), mesh(rbox(0.05, 0.32, 0.05, 0.02), M.black, 0.84, -0.02, 0)); return shade(g);
}

export function clock(M = palette()) {
  const g = new THREE.Group(); const f = new THREE.Group();
  f.add(mesh(lathe([[0, -0.06], [0.72, -0.06], [0.78, -0.03], [0.79, 0.04], [0.76, 0.085], [0.7, 0.09], [0.685, 0.05], [0, 0.045]], 128), M.satin));
  f.add(mesh(new THREE.CylinderGeometry(0.688, 0.688, 0.01, 96), M.ivory, 0, 0.046, 0));
  for (let i = 0; i < 60; i++) { const a = i / 60 * 6.2832, big = i % 5 === 0; const t = mesh(rbox(big ? 0.026 : 0.009, 0.008, big ? 0.12 : 0.05, 0.003, 2), M.black, Math.sin(a) * (big ? 0.585 : 0.62), 0.055, -Math.cos(a) * (big ? 0.585 : 0.62)); t.rotation.y = -a; f.add(t); }
  const hand = (len, w, ang, m, y) => { const h = new THREE.Group(); h.add(mesh(rbox(w, 0.012, len, 0.004), m, 0, y, -len / 2 + 0.06)); h.rotation.y = -ang; return h; };
  f.add(hand(0.4, 0.036, 2 / 12 * 6.2832, M.black, 0.066), hand(0.58, 0.026, 0, M.black, 0.078), hand(0.62, 0.01, 0.6 * 6.2832, M.red, 0.088));
  f.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 32), M.brass, 0, 0.075, 0)); f.rotation.x = Math.PI / 2; g.add(f); return shade(g);
}

export function tin(M = palette()) {
  const g = new THREE.Group();
  g.add(mesh(lathe([[0, -0.2], [0.58, -0.2], [0.6, -0.18], [0.6, 0.06], [0, 0.06]], 96), M.satin), mesh(lathe([[0, 0.24], [0.6, 0.24], [0.625, 0.215], [0.625, 0.02], [0.6, 0.015]], 96), M.leatherDark));
  g.add(mesh(new THREE.TorusGeometry(0.5, 0.008, 10, 90), M.brass, 0, 0.24, 0, [Math.PI / 2, 0, 0])); return shade(g);
}

export function bottle(M = palette(), glass = M.amber) {
  const g = new THREE.Group();
  g.add(mesh(lathe([[0, -0.75], [0.3, -0.75], [0.335, -0.72], [0.34, 0.2], [0.3, 0.33], [0.14, 0.42], [0.13, 0.52], [0, 0.52]], 80), glass));
  g.add(mesh(new THREE.CylinderGeometry(0.344, 0.344, 0.55, 80, 1, true), M.ivory, 0, -0.28, 0), mesh(new THREE.CylinderGeometry(0.346, 0.346, 0.03, 80, 1, true), M.red, 0, -0.1, 0), mesh(new THREE.CylinderGeometry(0.346, 0.346, 0.03, 80, 1, true), M.blue, 0, -0.16, 0));
  g.add(mesh(lathe([[0, 0.5], [0.15, 0.5], [0.15, 0.62], [0.05, 0.64], [0.045, 0.8], [0, 0.8]], 48), M.black), mesh(rbox(0.32, 0.075, 0.13, 0.03), M.black, 0.07, 0.83, 0)); return shade(g);
}

export const TOOLS = { tesoura: scissors, maquina: clipper, pincel: brush, navalha: razor, pente: comb, relogio: clock, pomada: tin, frasco: bottle };
