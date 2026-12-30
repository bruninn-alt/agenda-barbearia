// Renderização por acúmulo: cada quadro é a média de N passagens com luz, lente e reflexo sorteados
// sempre na mesma ordem. Resultado sem ruído piscando entre quadros e com sombra suave de verdade.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { build, CHAIR, EMBLEM, MIRROR, pose, ROOM } from './scene.js';
import { palette, TOOLS } from './models.js';
import { softboxEnv } from './materials.js';

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const seq = (i, d) => halton(i + 1, [2, 3, 5, 7, 11, 13, 17, 19][d]);

const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.setPixelRatio(1); renderer.toneMapping = THREE.NoToneMapping;
document.body.append(renderer.domElement);
const gl = renderer.getContext();
export const gpu = () => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); };

const rt = (w, h, type = THREE.HalfFloatType, depth = true) => new THREE.WebGLRenderTarget(w, h, { type, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
const addQuad = new FullScreenQuad(new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, k: { value: 1 } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: 'uniform sampler2D t; uniform float k; varying vec2 v; void main(){ gl_FragColor = min(texture2D(t, v), vec4(24.)) * k; }',
}));
const blurQuad = new FullScreenQuad(new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, d: { value: new THREE.Vector2() }, first: { value: 0 } }, depthTest: false,
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D t; uniform vec2 d; uniform float first; varying vec2 v; void main(){ vec3 s = vec3(0.); float w = 0.;
    for (int i = -12; i <= 12; i++) { float g = exp(-float(i*i) / 50.); vec3 c = texture2D(t, v + d * float(i)).rgb; if (first > .5) c = max(c - 1.15, 0.); s += c * g; w += g; } gl_FragColor = vec4(s / w, 1.); }`,
}));
const toneQuad = new FullScreenQuad(new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, b: { value: null }, e: { value: 1 }, vig: { value: 0.3 }, ivory: { value: 0 }, cut: { value: 0 } }, transparent: true, depthTest: false, blending: THREE.NoBlending,
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D t, b; uniform float e, vig, ivory, cut; varying vec2 v;
    vec3 curve(vec3 x){ return clamp((x * (2.35 * x + .06)) / (x * (2.2 * x + .62) + .16), 0., 1.); }
    vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
    void main(){ vec4 s = texture2D(t, v); float a = clamp(s.a, 0., 1.);
      vec3 c = s.rgb; if (cut > .5) c /= max(a, 1e-3); c = c * e + texture2D(b, v).rgb * .1 * (1. - cut);
      vec2 q = v - .5; c *= 1. - vig * smoothstep(.25, .95, length(q * vec2(1.1, 1.)));
      float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(c * vec3(.965, .985, 1.03), c * vec3(1.035, 1., .955), smoothstep(.02, .5, l));
      c = srgb(curve(c));
      float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); c += (n - .5) * .012;
      c = mix(c, vec3(.969, .953, .922), ivory);
      gl_FragColor = vec4(c, cut > .5 ? a : 1.); }`,
}));

function accumulate(w, h, samples, draw, tone) {
  const one = rt(w, h), sum = rt(w, h, THREE.FloatType, false), b1 = rt(w >> 2, h >> 2, THREE.HalfFloatType, false), b2 = rt(w >> 2, h >> 2, THREE.HalfFloatType, false);
  renderer.setRenderTarget(sum); renderer.setClearColor(0, 0); renderer.clear(); renderer.autoClear = false;
  for (let i = 0; i < samples; i++) {
    renderer.autoClear = true; draw(i, one); renderer.autoClear = false;
    addQuad.material.uniforms.t.value = one.texture; addQuad.material.uniforms.k.value = 1 / samples; renderer.setRenderTarget(sum); addQuad.render(renderer);
  }
  const u = blurQuad.material.uniforms; u.t.value = sum.texture; u.first.value = 1; u.d.value.set(2.2 / w * 2, 0); renderer.setRenderTarget(b1); blurQuad.render(renderer);
  u.t.value = b1.texture; u.first.value = 0; u.d.value.set(0, 2.2 / h * 2); renderer.setRenderTarget(b2); blurQuad.render(renderer);
  renderer.setSize(w, h, false); renderer.setRenderTarget(null); renderer.setClearColor(0, 0); renderer.clear();
  const v = toneQuad.material.uniforms; v.t.value = sum.texture; v.b.value = b2.texture; v.e.value = tone.exposure; v.vig.value = tone.vig ?? 0.3; v.ivory.value = tone.ivory ?? 0; v.cut.value = tone.cut ? 1 : 0; toneQuad.render(renderer);
  renderer.autoClear = true; [one, sum, b1, b2].forEach((x) => x.dispose());
}
const toWebp = (q) => new Promise((ok) => renderer.domElement.toBlob(async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); ok(btoa(s)); }, 'image/webp', q));

let S;
function stage() {
  if (S) return S;
  const s = build(); const { scene } = s;
  const pm = new THREE.PMREMGenerator(renderer); const street = pm.fromEquirectangular(s.street).texture;

  const dir = (size, ext) => { const l = new THREE.DirectionalLight('#fff', 1); l.castShadow = true; l.shadow.mapSize.set(size, size); Object.assign(l.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 0.5, far: 34 }); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.012; l.shadow.camera.layers.enable(3); scene.add(l, l.target); return l; };
  const spot = (size, angle, pen) => { const l = new THREE.SpotLight('#fff', 1, 0, angle, pen, 2); l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.camera.near = 0.06; l.shadow.camera.far = 12; l.shadow.bias = -0.0008; l.shadow.normalBias = 0.01; scene.add(l, l.target); return l; };
  const sun = dir(2048, 6.5), sky = dir(1024, 7.5), key = spot(1024, 0.72, 0.65), fix = spot(1024, 1.35, 0.9), vpl = spot(512, 1.45, 1);

  // Reflexo do piso e do espelho por câmera espelhada
  const refl = { tex: null, m: new THREE.Matrix4(), jit: new THREE.Vector2(), k: 1 };
  s.floorMat.onBeforeCompile = (sh) => {
    sh.uniforms.tR = { get value() { return refl.tex; } }; sh.uniforms.mR = { value: refl.m }; sh.uniforms.jR = { value: refl.jit };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mR; varying vec4 vR; varying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wR = modelMatrix * vec4(transformed, 1.); vW = wR.xyz; vR = mR * wR;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tR; uniform vec2 jR; varying vec4 vR; varying vec3 vW;')
      .replace('#include <opaque_fragment>', `vec2 uR = vR.xy / vR.w; float gR = roughnessFactor; uR += jR * gR * .042; vec3 vv = normalize(cameraPosition - vW); float f = .045 + .75 * pow(1. - max(vv.y, 0.), 4.2); outgoingLight += texture2D(tR, uR).rgb * f * (1.05 - gR * .75);\n#include <opaque_fragment>`);
  };
  s.mirrorMat.onBeforeCompile = (sh) => {
    sh.uniforms.tR = { get value() { return refl.mtex; } }; sh.uniforms.mR = { value: (refl.mm = new THREE.Matrix4()) }; sh.uniforms.gR = { get value() { return refl.glow ?? 0; } };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mR; varying vec4 vR;').replace('#include <project_vertex>', '#include <project_vertex>\nvR = mR * modelMatrix * vec4(transformed, 1.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tR; uniform float gR; varying vec4 vR;').replace('#include <opaque_fragment>', 'outgoingLight = texture2D(tR, vR.xy / vR.w).rgb * vec3(.86, .88, .87) + vec3(1.0, .93, .8) * gR;\n#include <opaque_fragment>');
  };
  refl.tex = new THREE.Texture(); refl.mtex = new THREE.Texture();

  // Ambiente interno capturado do próprio cenário: rebote quente para couro e cromados
  const outMats = new Set(), inMats = new Set();
  s.out.traverse((o) => o.isMesh && outMats.add(o.material)); s.inn.traverse((o) => o.isMesh && inMats.add(o.material)); s.seat.traverse((o) => o.isMesh && inMats.add(o.material));
  outMats.forEach((m) => { m.envMap = street; m.envMapIntensity = m === s.glass ? 1.35 : 0.22; }); s.glass.envMap = street;
  const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); const cc = new THREE.CubeCamera(0.05, 40, cube); cc.position.set(CHAIR.x + 0.5, 1.35, CHAIR.z + 0.9); scene.add(cc);
  scene.background = s.street; scene.backgroundIntensity = 0.9;
  S = Object.assign(s, { sun, sky, key, fix, vpl, refl, street });
  const fill = new THREE.AmbientLight('#e3c7a6', 2.2); scene.add(fill); lights(3, 1); s.seat.visible = false; cc.update(renderer, scene); s.seat.visible = true; scene.remove(fill);
  const room = pm.fromCubemap(cube.texture).texture; inMats.forEach((m) => { if (!outMats.has(m)) { m.envMap = room; m.envMapIntensity = 0.8; } }); s.sideMirror.envMapIntensity = 1; s.floorMat.envMapIntensity = 0.35;
  return S;
}

const WHITE = new THREE.Color('#fff');
const FIX = [ // luminárias secundárias: arandelas da bancada, halo do espelho, régua do teto
  { p: [-1.72, 2.35, -2.35], t: [-1.5, 0.6, -2.35], c: '#ffbd78', i: 5.5, r: 0.3 }, { p: [-1.72, 2.35, -4.75], t: [-1.5, 0.6, -4.75], c: '#ffbd78', i: 5.5, r: 0.3 },
  { p: [MIRROR.x, 2.72, -5.95], t: [MIRROR.x, 0.6, -5.9], c: '#ffc88e', i: 8, r: 0.4 }, { p: [1.5, 2.75, -2.2], t: [1.6, 0.4, -2.4], c: '#ffc48a', i: 4.2, r: 0.5 },
];
function lights(i, dim) {
  const { sun, sky, key, fix, vpl } = S; const r = (d) => seq(i, d);
  sun.position.set(-6.2 + (r(0) - 0.5) * 0.35, 6.4 + (r(1) - 0.5) * 0.35, 9.2); sun.target.position.set(0, 1.4, 0); sun.color.set('#ffd2a0'); sun.intensity = 4.6;
  const a = r(2) * 6.2832, z = Math.sqrt(r(3)); const y = Math.sqrt(1 - z * z); const d = new THREE.Vector3(Math.cos(a) * z, y * 0.9 + 0.08, Math.abs(Math.sin(a) * z) + 0.18).normalize();
  sky.position.copy(d).multiplyScalar(15).add(new THREE.Vector3(0, 1, 1)); sky.target.position.set(0, 1, 1); sky.color.set('#b7cbe2'); sky.intensity = 1.9;
  const q = r(4) * 6.2832, w = Math.sqrt(r(5)) * 0.13; key.position.set(CHAIR.x + Math.cos(q) * w, 2.28, CHAIR.z + 0.05 + Math.sin(q) * w); key.target.position.set(CHAIR.x, 0, CHAIR.z + 0.12); key.color.set('#ffd3a2'); key.intensity = 17 * dim;
  const f = FIX[i % FIX.length]; fix.position.set(f.p[0] + (r(6) - 0.5) * f.r, f.p[1], f.p[2] + (r(7) - 0.5) * f.r * 2); fix.target.position.set(...f.t); fix.color.set(f.c).lerp(WHITE, 0.3); fix.intensity = f.i * FIX.length * 0.6 * dim;
  // Rebote difuso: um ponto por passagem sobre piso, paredes e teto
  const side = i % 5, u = r(0) - 0.5, v = r(1), W = ROOM.half - 0.12, D = -0.4 - v * (ROOM.depth - 0.8); const P = [[u * 2 * W, 0.12, D, 0, 3, D], [-W, 0.5 + r(2) * 1.8, D, 3, 1, D], [W, 0.5 + r(2) * 1.8, D, -3, 1, D], [u * 2 * W, 2.8, D, 0, 0, D], [u * 2 * W, 0.6 + r(2) * 1.6, -ROOM.depth + 0.14, u, 1, 0]][side];
  vpl.position.set(P[0], P[1], P[2]); vpl.target.position.set(P[3], P[4], P[5]); vpl.color.set(['#d9c1a2', '#c99a6c', '#b98456', '#cbb193', '#d2a97c'][side]); vpl.intensity = 4.4 * dim;
  for (const l of [sun, sky, key, fix, vpl]) l.target.updateMatrixWorld();
}

const planeCam = new THREE.PerspectiveCamera();
function reflectPass(cam, plane, target, hide, matrix, shadows) {
  const M = new THREE.Matrix4(), n = plane.normal, c = plane.constant;
  M.set(1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.z, -2 * n.x * c, -2 * n.x * n.y, 1 - 2 * n.y * n.y, -2 * n.y * n.z, -2 * n.y * c, -2 * n.x * n.z, -2 * n.y * n.z, 1 - 2 * n.z * n.z, -2 * n.z * c, 0, 0, 0, 1);
  const pos = cam.position.clone().applyMatrix4(M); const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).add(cam.position).applyMatrix4(M); const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion).reflect(n);
  planeCam.position.copy(pos); planeCam.up.copy(up); planeCam.lookAt(dir); planeCam.projectionMatrix.copy(cam.projectionMatrix); planeCam.updateMatrixWorld(true); planeCam.matrixWorldInverse.copy(planeCam.matrixWorld).invert();
  matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(planeCam.projectionMatrix).multiply(planeCam.matrixWorldInverse);
  // Recorte oblíquo no plano do reflexo
  const pl = plane.clone().applyMatrix4(planeCam.matrixWorldInverse), v = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant + 0.002), P = planeCam.projectionMatrix.elements;
  const qv = new THREE.Vector4((Math.sign(v.x) + P[8]) / P[0], (Math.sign(v.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); v.multiplyScalar(2 / v.dot(qv)); P[2] = v.x; P[6] = v.y; P[10] = v.z + 1; P[14] = v.w; planeCam.projectionMatrixInverse.copy(planeCam.projectionMatrix).invert();
  hide.forEach((o) => { o.visible = false; }); renderer.shadowMap.autoUpdate = shadows; renderer.setRenderTarget(target); renderer.clear(); renderer.render(S.scene, planeCam); hide.forEach((o) => { o.visible = true; });
}

export async function frame({ kind = 'desktop', t = 0, w = 1600, h = 900, samples = 32, quality = 0.7, custom }) {
  stage(); renderer.shadowMap.autoUpdate = true; const cam = new THREE.PerspectiveCamera(40, w / h, 0.05, 60); const k = pose(cam, kind, t);
  if (custom) { cam.position.set(...custom.pos); cam.fov = custom.fov; cam.lookAt(...custom.at); k.shift = 0; k.side = 0; k.glow = 0; k.exposure = custom.exposure ?? 1.9; k.ivory = 0; k.letters = custom.letters ?? 0; k.focus = custom.focus ?? cam.position.distanceTo(new THREE.Vector3(...custom.at)); k.lens = custom.lens ?? 0.012; }
  S.L1.material.opacity = S.L2.material.opacity = k.letters; S.L1.visible = S.L2.visible = k.letters > 0.01; S.refl.glow = (k.glow ?? 0) * 1.5;
  const base = cam.clone(); const f1 = rt(w >> 1, h >> 1), f2 = rt(w >> 1, h >> 1); const lens = k.lens ?? 0.0035 + 0.006 * (k.inside ?? 1);
  const right = new THREE.Vector3(), up = new THREE.Vector3(), fwd = new THREE.Vector3(); base.matrixWorld.extractBasis(right, up, fwd);
  const mirrorOn = true;
  if (kind === 'mobile' && !custom) { S.L1.position.set(-0.98, 2.24, -4.9); S.L1.scale.setScalar(0.72); S.L2.position.set(-0.3, 1.74, -5.2); S.L2.scale.setScalar(0.62); }
  else { S.L1.position.set(-1.16, 1.7, -4.55); S.L1.scale.setScalar(1); S.L2.position.set(0.5, 1.16, -5.1); S.L2.scale.setScalar(1); }
  accumulate(w, h, samples, (i, out) => {
    const r1 = Math.sqrt(seq(i, 0)) * lens, a1 = seq(i, 1) * 6.2832; const jx = seq(i, 2) - 0.5, jy = seq(i, 3) - 0.5;
    cam.position.copy(base.position).addScaledVector(right, Math.cos(a1) * r1).addScaledVector(up, Math.sin(a1) * r1); cam.fov = base.fov; cam.quaternion.copy(base.quaternion); cam.updateProjectionMatrix();
    // Deslocamento de lente (verticais retas), subpixel e foco no plano da cena
    const dx = right.dot(cam.position.clone().sub(base.position)), dy = up.dot(cam.position.clone().sub(base.position)); const P = cam.projectionMatrix.elements;
    P[8] = -(k.side ?? 0) - dx / k.focus * P[0] + jx * 2 / w; P[9] = k.shift - dy / k.focus * P[5] + jy * 2 / h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld(true);
    lights(i, 1);
    const g = Math.sqrt(-2 * Math.log(1 - seq(i, 4) * 0.98)), th = seq(i, 5) * 6.2832; S.refl.jit.set(Math.cos(th) * g * 0.5, Math.sin(th) * g);
    renderer.setClearColor('#d8b48a', 1);
    if (i === 0) { renderer.shadowMap.autoUpdate = true; renderer.setRenderTarget(out); renderer.clear(); renderer.render(S.scene, cam); }
    // As sombras são recalculadas só na primeira passagem de cada amostra
    if (mirrorOn && S.refl.mm) { reflectPass(cam, new THREE.Plane(new THREE.Vector3(0, 0, 1), -(MIRROR.z - 0.03)), f2, [S.mirror], S.refl.mm, true); S.refl.mtex = f2.texture; }
    reflectPass(cam, new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.035), f1, [S.floor], S.refl.m, !(mirrorOn && S.refl.mm)); S.refl.tex = f1.texture;
    renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(out); renderer.clear(); renderer.render(S.scene, cam);
  }, { exposure: k.exposure, ivory: k.ivory, vig: 0.34 });
  f1.dispose(); f2.dispose();
  // Cantos do espaço da marca no vidro, em coordenadas normalizadas do quadro
  base.projectionMatrix.elements[9] = k.shift; base.projectionMatrix.elements[8] = -(k.side ?? 0); const E = EMBLEM, q = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => new THREE.Vector3(E.x + x * E.s / 2, E.y + y * E.s / 2, E.z)); const ok = q.every((p) => p.clone().applyMatrix4(base.matrixWorldInverse.copy(base.matrixWorld).invert()).z < -0.12);
  const quad = ok ? q.map((p) => { p.project(base); return [+(p.x * 0.5 + 0.5).toFixed(5), +(0.5 - p.y * 0.5).toFixed(5)]; }) : null;
  return { data: await toWebp(quality), quad };
}

export async function tool({ name, w = 640, h = 800, samples = 48, quality = 0.86, rot = [0, 0, 0], zoom = 1 }) {
  renderer.shadowMap.autoUpdate = true; const M = palette(); const scene = new THREE.Scene(); const pm = new THREE.PMREMGenerator(renderer); const env = pm.fromEquirectangular(softboxEnv()).texture; scene.environment = env; scene.environmentIntensity = 0.85;
  const o = TOOLS[name](M); const g = new THREE.Group(); g.add(o); g.rotation.set(...rot); scene.add(g);
  const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()); g.position.sub(c);
  const cam = new THREE.PerspectiveCamera(20, w / h, 0.1, 50); const dist = Math.max(s.y / 2 / Math.tan(Math.PI / 18), s.x / 2 / Math.tan(Math.PI / 18) / (w / h)) * 1.12 / zoom + s.z / 2; cam.position.set(0, 0, dist); cam.updateMatrixWorld();
  const l = new THREE.DirectionalLight('#fff4e4', 3); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); Object.assign(l.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.1, far: 14 }); l.shadow.bias = -0.0008; l.shadow.normalBias = 0.008; const f = new THREE.DirectionalLight('#cfdcf0', 0.8); scene.add(l, f, l.target);
  accumulate(w, h, samples, (i, out) => {
    const P = cam.projectionMatrix.elements; cam.updateProjectionMatrix(); P[8] = (seq(i, 0) - 0.5) * 2 / w; P[9] = (seq(i, 1) - 0.5) * 2 / h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    l.position.set(-3 + (seq(i, 2) - 0.5) * 2.4, 4.2 + (seq(i, 3) - 0.5) * 2, 4.4); f.position.set(4, seq(i, 4) * 3 - 1, 2.5); renderer.setRenderTarget(out); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam);
  }, { exposure: 1.05, vig: 0, cut: true });
  env.dispose(); return { data: await toWebp(quality) };
}

await document.fonts.load('300 100px "Manrope Variable"'); await document.fonts.load('800 100px "Manrope Variable"');
window.studio = { frame, tool, gpu, ready: true };
