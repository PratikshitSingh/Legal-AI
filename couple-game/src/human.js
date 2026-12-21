// A customisable human: MakeHuman body + sliders, clothes/hair that follow the
// body shape, and a skeleton whose joints are recomputed for every shape.
// Shape changes run on the CPU (rare); only facial expressions are GPU morphs.
import * as THREE from '../vendor/three.module.min.js';

const NV = 19158, BODY = 13380;
const BASE = new URL('../assets/', import.meta.url).href;
export const EXPR = ['blinkL', 'blinkR', 'smile', 'jaw', 'pucker', 'browUp', 'browDown', 'frown'];

const TYPES = { int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array, float32: Float32Array };
const packs = new Map(), textures = new Map();

export function loadPack(name) {
  if (!packs.has(name)) packs.set(name, (async () => {
    const res = await fetch(BASE + name + '.bin');
    if (!res.ok) throw new Error(`Could not load ${name} (${res.status})`);
    let buf = await res.arrayBuffer();
    const b = new Uint8Array(buf);
    if (b[0] === 0x1f && b[1] === 0x8b)
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const hl = new Uint32Array(buf, 0, 1)[0];
    const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
    const out = { ...h, a: {}, s: {} };
    for (const [k, v] of Object.entries(h.arrays)) {
      out.a[k] = new TYPES[v.t](buf, 4 + hl + v.o, v.n);
      if (v.s) out.s[k] = v.s;
    }
    return out;
  })().catch(e => { packs.delete(name); throw e; }));
  return packs.get(name);
}

export function loadTexture(name, srgb = true) {
  const key = name + srgb;
  if (!textures.has(key)) textures.set(key, new Promise((ok, no) => {
    new THREE.TextureLoader().load(BASE + name + '.webp', t => {
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping;
      ok(t);
    }, undefined, () => { textures.delete(key); no(new Error('Could not load ' + name)); });
  }));
  return textures.get(key);
}

export const loadManifest = () => fetch(BASE + 'manifest.json').then(r => r.json());

// light -> deep, sRGB
export const SKIN_TONES = ['#f6d9c8', '#eec4a8', '#dfaa86', '#c98f68', '#ab7350', '#8a5638', '#663c27', '#452819'];

export const DEFAULTS = {
  female: { sex: 'female', name: 'Maya', age: 26, height: 166, weight: -.15, muscle: 0, heritage: [1, 0, .25], tone: .28, tan: .15,
    headShape: 'oval', headAmount: .3, detail: { cheekbones: .35, eyeSize: .4, upperLip: .35, lowerLip: .3, jaw: -.45, noseWidth: -.35, eyeTilt: .2, chin: -.1 },
    hair: 'long', hairColor: '#4a2a1b', eyes: 'brownlight', lips: .45, lipColor: '#b5354a', stubble: 0,
    outfit: 'burgundy', outfitColor: null, shoes: 'none', glasses: false },
  male: { sex: 'male', name: 'Leo', age: 28, height: 181, weight: -.05, muscle: .35, heritage: [1, .15, 0], tone: .36, tan: .2,
    headShape: 'square', headAmount: .35, detail: { jaw: .2, chin: .1 },
    hair: 'short2', hairColor: '#2a1a12', eyes: 'green', lips: 0, lipColor: '#b5354a', stubble: .45,
    outfit: 'shirt', outfitColor: null, shoes: 'leather', glasses: false },
};

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- materials
function skinMaterial(u) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: .55, sheen: .35, sheenRoughness: .5, sheenColor: new THREE.Color('#ff9a80') });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float beard, shorts; varying float vBeard, vShorts;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBeard = beard; vShorts = shorts;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D lipMask; uniform vec3 lipColor, tint; uniform float lipAmt, stubble; varying float vBeard, vShorts;
      float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= tint;
        float lipM = texture2D(lipMask, vMapUv).r;
        float grain = h21(floor(vMapUv*1400.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(.34,.30,.30), clamp(vBeard,0.,1.)*stubble*(.45+.55*grain)*(1.-lipM));
        diffuseColor.rgb = mix(diffuseColor.rgb, lipColor*(.55+.9*dot(diffuseColor.rgb,vec3(.33))), lipM*lipAmt);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.025,.02,.025), step(.01, vShorts));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .28, lipM*(.35+lipAmt*.6));')
      // cheap subsurface look: warm light bleeding into the shaded side
      .replace('#include <opaque_fragment>', `
        outgoingLight += diffuseColor.rgb * vec3(.10,.028,.018) * (1.0 - saturate(dot(normal, normalize(vViewPosition)))*.75);
        #include <opaque_fragment>`);
  };
  return m;
}

function clothMaterial(u) {
  const m = new THREE.MeshStandardMaterial({ roughness: .82, side: THREE.DoubleSide, alphaTest: .4 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float dye; varying float vDye;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDye = dye;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 dyeColor; uniform float dyeAmt, dyeLum; varying float vDye;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float lum = dot(diffuseColor.rgb, vec3(.3,.59,.11));
        diffuseColor.rgb = mix(diffuseColor.rgb, dyeColor*clamp(.35+.65*lum/dyeLum, 0., 1.7), step(.5,vDye)*dyeAmt);`);
  };
  return m;
}

// ---------------------------------------------------------------- shared body data
let shared;
async function getShared() {
  if (shared) return shared;
  const p = await loadPack('body');
  return shared = {
    pack: p, bones: p.bones, si: p.a.skinIndex, sw: p.a.skinWeight, src: p.a.src, uv: p.a.uv, index: p.a.index,
  };
}
export const preload = () => Promise.all([getShared(), loadPack('eyes'), loadPack('teeth'), loadPack('lashes')]);

function addTarget(P, pack, name, w) {
  if (!w) return;
  const d = pack.a['t:' + name], ix = pack.a['i:' + name], k = pack.s['t:' + name] * w;
  if (!d) throw new Error('no target ' + name);
  if (!ix) for (let i = 0; i < d.length; i++) P[i] += d[i] * k;
  else for (let j = 0; j < ix.length; j++) {
    const v = ix[j] * 3; P[v] += d[j * 3] * k; P[v + 1] += d[j * 3 + 1] * k; P[v + 2] += d[j * 3 + 2] * k;
  }
}

/** Vertex normals on the un-split mesh, so UV seams stay invisible. */
function normals(P, src, index, n) {
  const N = new Float32Array(n * 3);
  for (let i = 0; i < index.length; i += 3) {
    const a = src[index[i]] * 3, b = src[index[i + 1]] * 3, c = src[index[i + 2]] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const q of [a, b, c]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l;
  }
  return N;
}
function gather(A, src, k = 3) {
  const o = new Float32Array(src.length * k);
  for (let i = 0; i < src.length; i++) for (let j = 0; j < k; j++) o[i * k + j] = A[src[i] * k + j];
  return o;
}

// ---------------------------------------------------------------- Human
export class Human {
  constructor(cfg) {
    this.cfg = cfg;
    this.root = new THREE.Group();
    this.meshes = {};
    this.expr = new Float32Array(EXPR.length);
    this.u = {
      skin: { lipMask: { value: null }, lipColor: { value: new THREE.Color() }, tint: { value: new THREE.Color(1, 1, 1) }, lipAmt: { value: 0 }, stubble: { value: 0 } },
      cloth: { dyeColor: { value: new THREE.Color() }, dyeAmt: { value: 0 }, dyeLum: { value: .3 } },
    };
    const std = o => new THREE.MeshStandardMaterial(o);
    this.mats = {
      body: skinMaterial(this.u.skin), outfit: clothMaterial(this.u.cloth), shoes: std({ roughness: .55, side: THREE.DoubleSide }),
      hair: std({ roughness: .48, side: THREE.DoubleSide, alphaTest: .38 }), eyes: std({ roughness: .08, envMapIntensity: 1.4 }),
      brows: std({ roughness: .9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }),
      lashes: std({ color: '#1a1210', transparent: true, depthWrite: false, side: THREE.DoubleSide }),
      teeth: std({ roughness: .25 }), glasses: std({ roughness: .3, side: THREE.DoubleSide, transparent: true }),
    };
    this.mats.hair.alphaToCoverage = true;
    this.seq = 0;
  }

  /** Apply a config. Loads whatever is missing first, so nothing half-dressed is ever shown. */
  async set(cfg) {
    this.cfg = cfg;
    const seq = ++this.seq, dark = cfg.tone > .62;
    const need = {
      outfit: cfg.outfit, shoes: cfg.shoes !== 'none' && cfg.shoes, hair: cfg.hair !== 'none' && 'hair_' + cfg.hair,
      eyes: 'eyes', brows: cfg.sex === 'male' ? 'brows_b' : 'brows_a', lashes: 'lashes', teeth: 'teeth', glasses: cfg.glasses && 'glasses',
    };
    const keys = Object.keys(need).filter(k => need[k]);
    const texName = { eyes: 'eye_' + cfg.eyes };
    const man = Human.manifest, of = man.outfits[cfg.sex].find(o => o.id === cfg.outfit);
    const [sh, ps, ts, skin, lip, nrm] = await Promise.all([
      getShared(), Promise.all(keys.map(k => loadPack(need[k]))), Promise.all(keys.map(k => loadTexture(texName[k] || need[k]))),
      loadTexture(`skin_${cfg.sex}_${dark ? 'dark' : 'light'}`), loadTexture('lips', false),
      of?.normal ? loadTexture(cfg.outfit + '_n', false) : null,
    ]);
    if (seq !== this.seq) return false;
    this.sh = sh; this.parts = {};
    keys.forEach((k, i) => { this.parts[k] = ps[i]; this.mats[k].map = ts[i]; this.mats[k].needsUpdate = true; });
    const B = this.mats.body; B.map = skin; this.u.skin.lipMask.value = lip;
    if (this.mats.outfit.normalMap !== nrm) { this.mats.outfit.normalMap = nrm; this.mats.outfit.needsUpdate = true; }
    B.needsUpdate = true;
    this.dyeAll = of?.whole; this.skirt = of?.whole || cfg.outfit === 'elegant_f'; this.mats.lashes.opacity = cfg.sex === 'male' ? .4 : .9;
    this.colors(); this.reshape();
    return true;
  }

  colors() {
    const c = this.cfg, dark = c.tone > .62, f = c.tone * (SKIN_TONES.length - 1), i = Math.min(SKIN_TONES.length - 2, f | 0);
    const want = new THREE.Color(SKIN_TONES[i]).lerp(new THREE.Color(SKIN_TONES[i + 1]), f - i);
    // a tan is less blue and green than red, not just darker
    want.multiply(new THREE.Color(1, 1, 1).lerp(new THREE.Color(.72, .50, .34), c.tan * (1 - c.tone * .5)));
    const avg = Human.manifest.skins[`${c.sex}_${dark ? 'dark' : 'light'}`];
    const a = new THREE.Color().setRGB(avg[0] / 255, avg[1] / 255, avg[2] / 255, THREE.SRGBColorSpace);
    this.u.skin.tint.value.setRGB(want.r / a.r, want.g / a.g, want.b / a.b);
    this.u.skin.lipColor.value.set(c.lipColor); this.u.skin.lipAmt.value = c.lips * .85;
    this.u.skin.stubble.value = c.stubble;
    this.mats.hair.alphaTest = c.hair === 'afro' ? .12 : .38;
    this.mats.hair.color.set(c.hairColor).multiplyScalar(2.1);
    this.mats.brows.color.set(c.hairColor).multiplyScalar(.9);
    this.u.cloth.dyeAmt.value = c.outfitColor ? 1 : 0;
    if (c.outfitColor) this.u.cloth.dyeColor.value.set(c.outfitColor);
  }

  reshape() {
    const c = this.cfg, pk = this.sh.pack, g = c.sex, P = new Float32Array(NV * 3);
    const [ca, af, as] = c.heritage, sum = ca + af + as || 1;
    addTarget(P, pk, g + '.caucasian', (ca || (sum === 1 && !af && !as ? 1 : 0)) / sum);
    addTarget(P, pk, g + '.african', af / sum); addTarget(P, pk, g + '.asian', as / sum);
    addTarget(P, pk, g + '.old', Math.max(0, (c.age - 25) / 75));
    const signed = (n, v) => v && addTarget(P, pk, n + (v > 0 ? '+' : '-'), Math.abs(v));
    signed(g + '.weight', c.weight); signed(g + '.muscle', c.muscle);
    if (c.headShape) addTarget(P, pk, 'head.' + c.headShape, c.headAmount);
    for (const [k, v] of Object.entries(c.detail)) signed(k, v);

    // Height: solve for the exact centimetres, first with the height morph, then scale.
    const span = Q => { let a = 1e9, b = -1e9; for (let i = 1; i < BODY * 3; i += 3) { if (Q[i] < a) a = Q[i]; if (Q[i] > b) b = Q[i]; } return [a, b]; };
    const want = c.height / 100, h0 = span(P)[1] - span(P)[0], dir = want > h0 ? '.height+' : '.height-';
    const Q = P.slice(); addTarget(Q, pk, g + dir, 1);
    const h1 = span(Q)[1] - span(Q)[0], t = Math.min(1, Math.max(0, (want - h0) / (h1 - h0)));
    addTarget(P, pk, g + dir, t);
    const [lo, hi] = span(P), k = want / (hi - lo);
    for (let i = 0; i < P.length; i++) P[i] = (i % 3 === 1 ? P[i] - lo : P[i]) * k;
    this.P = P; this.scale = k;

    // skeleton: every bone's rest rotation is identity, which keeps the animation maths simple
    const mean = l => { const r = v3(); for (const i of l) r.add(v3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])); return r.divideScalar(l.length); };
    const B = this.sh.bones;
    this.rest = {}; this.tail = {};
    B.forEach(b => { this.rest[b.name] = mean(b.head); this.tail[b.name] = mean(b.tail); });
    if (!this.bone) {
      this.bone = {}; this.list = B.map(b => { const o = new THREE.Bone(); o.name = b.name; return this.bone[b.name] = o; });
      B.forEach((b, i) => (b.parent < 0 ? this.root : this.list[b.parent]).add(this.list[i]));
      this.skeleton = new THREE.Skeleton(this.list, this.list.map(() => new THREE.Matrix4()));
    }
    this.ix ||= Object.fromEntries(B.map((b, i) => [b.name, i]));
    B.forEach((b, i) => {
      const r = this.rest[b.name];
      this.list[i].position.copy(r); if (b.parent >= 0) this.list[i].position.sub(this.rest[B[b.parent].name]);
      this.skeleton.boneInverses[i].makeTranslation(-r.x, -r.y, -r.z);
    });

    // body
    const hidden = new Uint8Array(BODY);
    for (const k of ['outfit', 'shoes']) if (this.parts[k]) for (const i of this.parts[k].a.del) hidden[i] = 1;
    const { src, uv, index, si, sw } = this.sh, idx = [];
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i], b = index[i + 1], d = index[i + 2];
      if (!(hidden[src[a]] && hidden[src[b]] && hidden[src[d]])) idx.push(a, b, d);
    }
    this.measure();
    // tuck skin in slightly under cloth, so it can't poke through when joints bend
    const shown = P.slice(), N0 = normals(P, src, index, NV), tuck = new Uint8Array(NV);
    for (const k of ['outfit', 'shoes']) if (this.parts[k]) { const { refs, w } = this.parts[k].a; for (let i = 0; i < refs.length; i++) if (w[i] > .02) tuck[refs[i]] = 1; }
    // patches of skin the garment spans without touching count as covered too
    const par = Int32Array.from({ length: BODY }, (_, i) => i), root = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    const size = new Int32Array(BODY), touches = new Uint8Array(BODY);
    for (let i = 0; i < index.length; i += 3) for (let j = 0; j < 3; j++) { const a = src[index[i + j]], b = src[index[i + (j + 1) % 3]]; if (!tuck[a] && !tuck[b]) par[root(a)] = root(b); }
    for (let i = 0; i < index.length; i += 3) for (let j = 0; j < 3; j++) { const a = src[index[i + j]], b = src[index[i + (j + 1) % 3]]; if (!tuck[a] && tuck[b]) touches[root(a)] = 1; if (!tuck[b] && tuck[a]) touches[root(b)] = 1; }
    for (let i = 0; i < BODY; i++) if (!tuck[i]) size[root(i)]++;
    const isle = []; for (let i = 0; i < BODY; i++) if (!tuck[i] && touches[root(i)] && size[root(i)] < 220) isle.push(i);
    for (const i of isle) tuck[i] = 1;
    // depth grows with distance from the garment's edge, so hems stay tight and the middle is safe
    const ring = new Uint8Array(NV).fill(4);
    for (let i = 0; i < BODY; i++) if (!tuck[i]) ring[i] = 0;
    for (let pass = 1; pass < 4; pass++) for (let i = 0; i < index.length; i += 3) {
      const t = [src[index[i]], src[index[i + 1]], src[index[i + 2]]], lo = Math.min(ring[t[0]], ring[t[1]], ring[t[2]]);
      if (lo === pass - 1) for (const q of t) if (ring[q] > pass) ring[q] = pass;
    }
    for (let i = 0; i < BODY; i++) if (ring[i]) for (let j = 0; j < 3; j++) shown[i * 3 + j] -= N0[i * 3 + j] * .006 * ring[i];
    // under a skirt the body wears shorts
    const shorts = new Float32Array(NV);
    if (this.skirt) for (let i = 0; i < BODY; i++) shorts[i] = P[i * 3 + 1] < this.rest.Hips.y + .04 && P[i * 3 + 1] > this.rest.LeftUpLeg.y - .2 * k && Math.abs(P[i * 3]) < .3 * k ? 1 : 0;
    const beard = this.beardMask();
    const eD = this.exprDeltas();
    this.mesh('body', gather(shown, src), gather(N0, src), uv, new Uint16Array(idx),
      gatherU8(si, src), gatherU8(sw, src), eD.map(d => gather(d, src)), { beard: gather(beard, src, 1), shorts: gather(shorts, src, 1) });

    this.soleDrop = 0;
    for (const part of ['outfit', 'shoes', 'hair', 'eyes', 'brows', 'lashes', 'teeth', 'glasses']) {
      if (!this.parts[part]) { const m = this.meshes[part]; if (m) m.visible = false; continue; }
      this.fit(part, this.parts[part].a, eD);
    }
  }

  exprDeltas() {
    const pk = this.sh.pack;
    return EXPR.map(e => { const d = new Float32Array(NV * 3); addTarget(d, pk, 'x.' + e, this.scale); return d; });
  }

  /** Clothes, hair, eyes... each vertex rides on three body vertices. */
  fit(part, a, eD) {
    const P = this.P, n = a.refs.length / 3, Q = new Float32Array(n * 3), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
    const nb = this.list.length, acc = new Float32Array(nb), rigid = { hair: 0, glasses: 1, teeth: 1, brows: 1, lashes: 1 }[part];
    const headI = this.sh.bones.findIndex(b => b.name === 'Head');
    for (let i = 0; i < n; i++) {
      acc.fill(0);
      for (let j = 0; j < 3; j++) {
        const r = a.refs[i * 3 + j], w = a.w[i * 3 + j];
        for (let k = 0; k < 3; k++) Q[i * 3 + k] += P[r * 3 + k] * w;
        for (let k = 0; k < 4; k++) acc[this.sh.si[r * 4 + k]] += Math.max(0, w) * this.sh.sw[r * 4 + k];
      }
      for (let k = 0; k < 3; k++) Q[i * 3 + k] += a.off[i * 3 + k] * this.scale;
      if (rigid) { si[i * 4] = headI; sw[i * 4] = 255; continue; }
      if (part === 'outfit' && this.skirt && Q[i * 3 + 1] < this.rest.Hips.y) {
        // a skirt hangs between the legs instead of splitting along the middle
        const L = this.ix.LeftUpLeg, R = this.ix.RightUpLeg, l2 = this.ix.LeftLeg, r2 = this.ix.RightLeg, s = acc[L] + acc[R] + acc[l2] + acc[r2];
        let u = Math.min(1, Math.max(0, Q[i * 3] / (.2 * this.scale) + .5)); u = u * u * (3 - 2 * u);
        acc[l2] = acc[r2] = 0; acc[L] = s * u; acc[R] = s * (1 - u);
      }
      let tot = 0; const top = [];
      for (let q = 0; q < 4; q++) { let m = 0; for (let b = 1; b < nb; b++) if (acc[b] > acc[m]) m = b; top.push([m, acc[m]]); tot += acc[m]; acc[m] = 0; }
      top.forEach(([b, w], q) => { si[i * 4 + q] = b; sw[i * 4 + q] = Math.round(w / (tot || 1) * 255); });
    }
    if (part === 'shoes') for (let i = 1; i < Q.length; i += 3) this.soleDrop = Math.max(this.soleDrop, -Q[i]);
    if (part === 'shoes') {   // socks stay inside the trouser leg
      const q = normals(Q, a.src, a.index, n), y = this.rest.LeftFoot.y + .025;
      for (let i = 0; i < n; i++) if (Q[i * 3 + 1] > y && !this.skirt) for (let j = 0; j < 3; j += 2) Q[i * 3 + j] -= q[i * 3 + j] * .014;
    }
    const ex = {};
    if (part === 'outfit') ex.dye = gather(this.dyeMask(a, Q, n), a.src, 1);
    if (part === 'outfit') { const q = normals(Q, a.src, a.index, n); for (let i = 0; i < Q.length; i++) Q[i] += q[i] * .0025; }
    let morph = null;
    if (['brows', 'lashes', 'teeth'].includes(part)) morph = eD.map(d => {
      const m = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) m[i * 3 + k] += d[a.refs[i * 3 + j] * 3 + k] * a.w[i * 3 + j];
      return gather(m, a.src);
    });
    this.mesh(part, gather(Q, a.src), gather(normals(Q, a.src, a.index, n), a.src), a.uv, a.index, gatherU8(si, a.src), gatherU8(sw, a.src), morph, ex);
  }

  /** 1 on the top garment (or whole dress), so dyeing a tee leaves the jeans alone. */
  dyeMask(a, Q, n) {
    const p = Int32Array.from({ length: n }, (_, i) => i);
    const f = i => { while (p[i] !== i) i = p[i] = p[p[i]]; return i; };
    for (let i = 0; i < a.index.length; i += 3) { const r = f(a.src[a.index[i]]); p[f(a.src[a.index[i + 1]])] = r; p[f(a.src[a.index[i + 2]])] = r; }
    const top = new Float32Array(n).fill(-9), y = this.rest.Spine2.y;
    for (let i = 0; i < n; i++) { const r = f(i); top[r] = Math.max(top[r], Q[i * 3 + 1]); }
    const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = this.dyeAll || top[f(i)] > y ? 1 : 0;
    // average brightness of the dyed area, so any fabric takes any colour
    const im = this.mats.outfit.map.image, S = 64, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const x = cv.getContext('2d'); x.drawImage(im, 0, 0, S, S); const d = x.getImageData(0, 0, S, S).data;
    let s = 0, m = 0; const lin = v => (v / 255) ** 2.2;
    for (let i = 0; i < a.src.length; i += 3) if (o[a.src[i]]) {
      const q = (Math.min(S - 1, Math.max(0, (1 - a.uv[i * 2 + 1]) * S | 0)) * S + Math.min(S - 1, Math.max(0, a.uv[i * 2] * S | 0))) * 4;
      if (d[q + 3] > 99) { s += .3 * lin(d[q]) + .59 * lin(d[q + 1]) + .11 * lin(d[q + 2]); m++; }
    }
    this.u.cloth.dyeLum.value = Math.max(.004, s / (m || 1));
    return o;
  }

  beardMask() {
    const P = this.P, o = new Float32Array(NV), m = this.anchor.mouth, H = this.rest.Head, k = this.scale;
    const my = m.y + H.y, mz = m.z + H.z, ear = H.z + .015 * k;
    const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
    for (let i = 0; i < BODY; i++) {
      const x = Math.abs(P[i * 3]), y = P[i * 3 + 1], z = P[i * 3 + 2];
      const upper = my + .016 * k + Math.max(0, x - .025) * .62;     // moustache line rising to sideburns
      o[i] = (1 - sm(upper - .004, upper + .008, y)) * sm(my - .10 * k, my - .062 * k, y) * sm(ear, ear + .03, z) * (z < mz + .004 ? 1 : .6);
    }
    return o;
  }

  /** Contact points in bone space. Hugs and kisses aim at these, so they fit any body. */
  measure() {
    const P = this.P, R = this.rest, { si, sw } = this.sh, k = this.scale, bi = n => this.sh.bones.findIndex(b => b.name === n);
    const torso = new Set(['Hips', 'Spine', 'Spine1', 'Spine2', 'LeftShoulder', 'RightShoulder', 'LeftUpLeg', 'RightUpLeg'].map(bi));
    const headI = bi('Head');
    const surf = (y, dx, dz, set = torso, x0 = 0, w = .035, h = .02) => {
      let best = -9, z0 = R.Spine1.z;
      for (let i = 0; i < BODY; i++) {
        if (Math.abs(P[i * 3 + 1] - y) > h || !set.has(si[i * 4])) continue;
        const x = P[i * 3] - x0, z = P[i * 3 + 2] - z0;
        if (Math.abs(x * dz - z * dx) < w) best = Math.max(best, x * dx + z * dz);
      }
      return best < -8 ? .12 : best;
    };
    const at = (bone, y, dx, dz, x0 = 0) => {
      const d = surf(y, dx, dz, torso, x0) + .008;
      return v3(x0 + dx * d, y, R.Spine1.z + dz * d).sub(R[bone]);
    };
    let mz = -9, my = 0; const jm = R.Head.y + (this.tail.Head.y - R.Head.y) * .32, hs = new Set([headI]);
    // lips: the most forward point near the middle, below the nose tip
    let noseY = 0, nz = -9;
    for (let i = 0; i < BODY; i++) if (hs.has(si[i * 4]) && Math.abs(P[i * 3]) < .01 && P[i * 3 + 2] > nz) { nz = P[i * 3 + 2]; noseY = P[i * 3 + 1]; }
    for (let i = 0; i < BODY; i++) {
      const y = P[i * 3 + 1];
      if (hs.has(si[i * 4]) && Math.abs(P[i * 3]) < .008 && y < noseY - .021 * k && y > noseY - .05 * k && P[i * 3 + 2] > mz) { mz = P[i * 3 + 2]; my = y; }
    }
    const eyeY = (R.LeftEye.y + R.RightEye.y) / 2, chestY = R.Spine2.y + .02, waistY = R.Spine1.y, shY = R.LeftArm.y;
    let cheekX = 0; for (let i = 0; i < BODY; i++) if (hs.has(si[i * 4]) && Math.abs(P[i * 3 + 1] - (my + .02)) < .008 && P[i * 3 + 2] > R.LeftEye.z - .035 * k && P[i * 3 + 2] < R.LeftEye.z - .01 * k) cheekX = Math.max(cheekX, P[i * 3]);
    this.anchor = {
      mouth: v3(0, my, mz).sub(R.Head), eyes: v3(0, eyeY, R.LeftEye.z + .02).sub(R.Head), jm,
      cheekL: v3(cheekX, my + .02, R.LeftEye.z - .02 * k).sub(R.Head), cheekR: v3(-cheekX, my + .02, R.LeftEye.z - .02 * k).sub(R.Head),
      backUpL: at('Spine2', chestY, 0, -1, .07 * k), backUpR: at('Spine2', chestY, 0, -1, -.07 * k),
      backLowL: at('Spine1', waistY, 0, -1, .05 * k), backLowR: at('Spine1', waistY, 0, -1, -.05 * k),
      sideL: at('Spine', R.Spine.y + .05, 1, 0), sideR: at('Spine', R.Spine.y + .05, -1, 0),
      belly: at('Spine', R.Spine.y + .04, 0, 1), chest: at('Spine2', shY - .06, 0, 1, -.06 * k),
      topL: v3(R.LeftArm.x * .82, shY + .055 * k, R.LeftArm.z).sub(R.Spine2), topR: v3(R.RightArm.x * .82, shY + .055 * k, R.RightArm.z).sub(R.Spine2),
    };
    this.depth = { chest: surf(chestY, 0, 1) + R.Spine1.z, belly: surf(R.Spine.y + .04, 0, 1) + R.Spine1.z, back: surf(chestY, 0, -1) - R.Spine1.z, side: surf(chestY, 1, 0) };
    this.depth.front = Math.max(this.depth.chest, this.depth.belly);
    this.dim = { hipY: R.Hips.y, legY: R.LeftUpLeg.y, ankleY: R.LeftFoot.y, shY, mouthY: my, headTop: this.cfg.height / 100,
      leg: R.LeftUpLeg.distanceTo(R.LeftLeg) + R.LeftLeg.distanceTo(R.LeftFoot), arm: R.LeftArm.distanceTo(R.LeftForeArm) + R.LeftForeArm.distanceTo(R.LeftHand) };
  }

  mesh(name, pos, nor, uv, index, si, sw, morph, extra = {}) {
    let m = this.meshes[name];
    m?.geometry.dispose();
    const g = new THREE.BufferGeometry(), A = (n, a, k, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, k, norm));
    A('position', pos, 3); A('normal', nor, 3); A('uv', uv, 2); A('skinIndex', si, 4); A('skinWeight', sw, 4, true);
    for (const [k, v] of Object.entries(extra)) A(k, v, 1);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    if (morph) { g.morphAttributes.position = morph.map(d => new THREE.BufferAttribute(d, 3)); g.morphTargetsRelative = true; }
    if (m) { m.geometry = g; m.visible = true; }
    else {
      m = this.meshes[name] = new THREE.SkinnedMesh(g, this.mats[name]);
      m.name = name; m.frustumCulled = false; m.castShadow = !['brows', 'lashes', 'teeth', 'eyes'].includes(name); m.receiveShadow = true;
      m.renderOrder = { lashes: 3, brows: 2, glasses: 4 }[name] || 0;
      this.root.add(m); m.bind(this.skeleton, new THREE.Matrix4());
    }
    m.updateMorphTargets(); if (morph) m.morphTargetInfluences = Array.from(this.expr);
  }

  setExpr(e) {
    for (const n of ['body', 'brows', 'lashes', 'teeth']) { const m = this.meshes[n]; if (m?.morphTargetInfluences) for (let i = 0; i < e.length; i++) m.morphTargetInfluences[i] = e[i]; }
  }
}

function gatherU8(A, src) {
  const o = new Uint8Array(src.length * 4);
  for (let i = 0; i < src.length; i++) for (let j = 0; j < 4; j++) o[i * 4 + j] = A[src[i] * 4 + j];
  return o;
}
