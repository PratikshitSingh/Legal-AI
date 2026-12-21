// The three date spots. Everything here is built from primitives and canvas
// textures, so a location costs no download.
import * as THREE from '../vendor/three.module.min.js';
const { sin, cos, PI, random } = Math;
const rnd = (a, b) => a + random() * (b - a);

function canvas(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); } return t;
}
const noise = (x, w, h, n, a, cols) => { for (let i = 0; i < n; i++) { x.globalAlpha = random() * a; x.fillStyle = cols[i % cols.length]; x.fillRect(random() * w, random() * h, rnd(1, 3), rnd(1, 3)); } x.globalAlpha = 1; };
const planks = (base, vary, rep) => canvas(512, 512, (x, w, h) => {
  for (let i = 0; i < 8; i++) for (let j = -1; j < 2; j++) {
    const c = new THREE.Color(base).offsetHSL(0, 0, rnd(-vary, vary)); x.fillStyle = '#' + c.getHexString(); const y = (i % 3) * 90 + j * 300; x.fillRect(i * 64, y, 63, 299);
    x.globalAlpha = .13; x.strokeStyle = '#1a0c06'; for (let k = 0; k < 7; k++) { const a = i * 64 + rnd(4, 60); x.beginPath(); x.moveTo(a, y); x.bezierCurveTo(a + rnd(-6, 6), y + 100, a + rnd(-6, 6), y + 200, a, y + 299); x.stroke(); } x.globalAlpha = 1;
  }
}, rep);
const fabric = (c, rep) => canvas(128, 128, (x, w, h) => { x.fillStyle = c; x.fillRect(0, 0, w, h); noise(x, w, h, 5000, .14, ['#fff', '#000']); }, rep);

class Kit {
  constructor() { this.g = new THREE.Group(); this.colliders = []; this.ticks = []; }
  mat(o) { return new THREE.MeshStandardMaterial({ roughness: .8, ...o }); }
  add(geo, mat, x = 0, y = 0, z = 0, o = {}) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (o.r) m.rotation.set(...o.r);
    m.castShadow = o.cast ?? true; m.receiveShadow = true; (o.to || this.g).add(m); return m;
  }
  box(w, h, d, mat, x, y, z, o) { return this.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, o); }
  /** Box with soft edges, for cushions. */
  soft(w, h, d, mat, x, y, z, o, r = .05) {
    const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r;
    s.absarc(a, b, r, 0, PI / 2); s.absarc(-a, b, r, PI / 2, PI); s.absarc(-a, -b, r, PI, 1.5 * PI); s.absarc(a, -b, r, 1.5 * PI, 2 * PI);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelSize: 0, bevelThickness: r, bevelSegments: 4, curveSegments: 5 }); g.translate(0, 0, -d / 2 + r);
    return this.add(g, mat, x, y, z, o);
  }
  cyl(a, b, h, mat, x, y, z, o, n = 20) { return this.add(new THREE.CylinderGeometry(a, b, h, n), mat, x, y, z, o); }
  ball(r, mat, x, y, z, o) { return this.add(new THREE.SphereGeometry(r, 20, 14), mat, x, y, z, o); }
  block(x, z, w, d) { this.colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }); }
  light(c, i, d, x, y, z) { const l = new THREE.PointLight(c, i, d, 1.8); l.position.set(x, y, z); this.g.add(l); return l; }
  plant(x, z, s = 1) {
    const pot = this.mat({ color: '#c9694a' }), leaf = this.mat({ color: '#3f7a46', side: THREE.DoubleSide, roughness: .55 });
    this.cyl(.17 * s, .12 * s, .3 * s, pot, x, .15 * s, z);
    const g = new THREE.PlaneGeometry(.16, .75, 2, 5), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const t = P.getY(i) / .75 + .5; P.setXYZ(i, P.getX(i) * sin(PI * Math.min(1, t * .92 + .08)), t * .7, t * t * .34 + Math.abs(P.getX(i)) * .3); } g.computeVertexNormals();
    for (let i = 0; i < 13; i++) { const m = this.add(g, leaf, x, .28 * s, z, { r: [rnd(-.1, .4), i * 2.4, 0] }); m.rotation.order = 'YXZ'; m.scale.setScalar(s * rnd(.7, 1.25)); }
    this.colliders.push({ c: 1, x, z, r: .22 * s });
  }
  bulbs(a, b, n, sag = .45, col = '#ffd9a0') {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), pts = [], im = new THREE.InstancedMesh(new THREE.SphereGeometry(.033, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.2) }), n), m = new THREE.Matrix4();
    for (let i = 0; i <= 30; i++) { const p = A.clone().lerp(B, i / 30); p.y -= sag * sin(PI * i / 30); pts.push(p); }
    const c = new THREE.CatmullRomCurve3(pts); for (let i = 0; i < n; i++) { const p = c.getPoint((i + .5) / n); im.setMatrixAt(i, m.makeTranslation(p.x, p.y - .05, p.z)); }
    this.g.add(im, new THREE.Mesh(new THREE.TubeGeometry(c, 30, .006, 4), new THREE.MeshBasicMaterial({ color: '#1c1512' })));
  }
  sky(stops, r = 60) {
    const t = canvas(4, 512, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); stops.forEach(([p, c]) => g.addColorStop(p, c)); x.fillStyle = g; x.fillRect(0, 0, w, h); });
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 24), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false })); m.renderOrder = -1; this.g.add(m); return m;
  }
  sun(c, i, x, y, z, size, s = 7) {
    const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.bias = -.0004; l.shadow.normalBias = .02;
    Object.assign(l.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: .5, far: 30 }); this.g.add(l, l.target); return l;
  }
  sofa(x, z, col, w = 1.9) {
    const m = this.mat({ map: fabric(col, [2, 2]), roughness: .95 }), leg = this.mat({ color: '#3a241a' });
    this.soft(w, .24, .86, m, x, .2, z); for (const i of [-1, 1]) this.soft(w / 2 - .03, .16, .74, m, x + i * w / 4, .36, z + .06, {}, .06);
    this.soft(w, .56, .2, m, x, .56, z - .37, { r: [-.12, 0, 0] }, .08); for (const i of [-1, 1]) { this.soft(.17, .46, .86, m, x + i * (w / 2 + .06), .36, z, {}, .07); for (const j of [-1, 1]) this.cyl(.022, .016, .1, leg, x + i * (w / 2 - .05), .05, z + j * .35); }
    this.block(x, z - .05, w + .34, .86);
    return { x, z: z + .10, yaw: 0, h: .43 };
  }
  dispose() { this.g.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } o.shadow?.map?.dispose(); }); }
}

const windows = (n = 1) => canvas(128, 256, (x, w, h) => {
  x.fillStyle = '#0b0a12'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 26; j++) if (random() < .38) { x.fillStyle = ['#ffcf8a', '#ffe3b5', '#ff9f6b', '#a9c6e8'][random() * 3.3 | 0]; x.globalAlpha = rnd(.35, 1); x.fillRect(5 + i * 10, 6 + j * 9.6, 6, 5); } x.globalAlpha = 1;
}, [n, 1]);
function skyline(k, r0, r1, y0, arc = [0, 2 * PI], n = 90) {
  const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, .5, 0);
  for (let v = 0; v < 3; v++) {
    const im = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: windows(1 + v % 2) }), n / 3), m = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < n / 3; i++) { const a = rnd(...arc), r = rnd(r0, r1); m.compose(new THREE.Vector3(sin(a) * r, y0, cos(a) * r), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a + rnd(-.3, .3)), new THREE.Vector3(rnd(2.5, 6), rnd(8, 27), rnd(2.5, 6))); im.setMatrixAt(i, m); im.setColorAt(i, new THREE.Color().setScalar(rnd(.45, 1))); }
    im.frustumCulled = false; k.g.add(im);
  }
}

// ---------------------------------------------------------------- Home
function home(q) {
  const k = new Kit(), W = 7.6, D = 6.2, H = 2.9;
  k.add(new THREE.PlaneGeometry(W, D), k.mat({ map: planks('#a9714a', .05, [3, 2.4]), roughness: .5 }), 0, 0, 0, { r: [-PI / 2, 0, 0], cast: false });
  const wall = k.mat({ color: '#b5523f' }), wall2 = k.mat({ color: '#e9cdb4' }), white = k.mat({ color: '#f3e6d8' }), wood = k.mat({ map: planks('#6d432b', .04, [1, 1]), roughness: .6 }), brass = k.mat({ color: '#c79a52', metalness: .8, roughness: .3 });
  const P = (w, h, m, x, y, z, ry) => k.add(new THREE.PlaneGeometry(w, h), m, x, y, z, { r: [0, ry, 0], cast: false });
  // back wall with a big window onto the city
  P(1.9, H, wall, -W / 2 + .95, H / 2, -D / 2, 0); P(2.5, H, wall, W / 2 - 1.25, H / 2, -D / 2, 0); P(3.2, .5, wall, -.3, .25, -D / 2, 0); P(3.2, .4, wall, -.3, H - .2, -D / 2, 0);
  P(D, H, wall2, -W / 2, H / 2, 0, PI / 2); P(D, H, wall2, W / 2, H / 2, 0, -PI / 2); P(W, H, wall2, 0, H / 2, D / 2, PI);
  for (const x of [-1.9, -.83, .23, 1.3]) k.box(.05, 2, .07, white, x, 1.5, -D / 2); for (const y of [.5, 2.5]) k.box(3.25, .06, .12, white, -.3, y, -D / 2);
  const cg = new THREE.PlaneGeometry(.62, 2.45, 24, 1), cp = cg.attributes.position; for (let i = 0; i < cp.count; i++) cp.setZ(i, .05 * sin(cp.getX(i) * 62)); cg.computeVertexNormals();
  const cur = k.mat({ color: '#f0d9bf', side: THREE.DoubleSide }); k.add(cg, cur, -2.2, 1.45, -D / 2 + .12); k.add(cg, cur, 1.6, 1.45, -D / 2 + .12); k.cyl(.014, .014, 4.6, brass, -.3, 2.69, -D / 2 + .12, { r: [0, 0, PI / 2] });
  k.sky([[0, '#0d0b1c'], [.45, '#2a1838'], [.52, '#7c3550'], [.6, '#1a1024']]); skyline(k, 26, 48, -16, [PI * .7, PI * 1.3], 60);
  // rug
  k.add(new THREE.CircleGeometry(1.75, 64), k.mat({ roughness: 1, map: canvas(512, 512, (x, w) => { [['#f1dcc0', 256], ['#c24a3a', 236], ['#f1dcc0', 214], ['#2f5d57', 196], ['#e9b25a', 150], ['#f1dcc0', 138], ['#c24a3a', 88], ['#f1dcc0', 44]].forEach(([c, r]) => { x.fillStyle = c; x.beginPath(); x.arc(256, 256, r, 0, 7); x.fill(); }); x.fillStyle = '#c24a3a'; for (let i = 0; i < 24; i++) { x.save(); x.translate(256, 256); x.rotate(i * PI / 12); x.beginPath(); x.moveTo(-11, -160); x.lineTo(0, -188); x.lineTo(11, -160); x.fill(); x.restore(); } noise(x, w, w, 20000, .12, ['#fff', '#000']); }) }), .35, .012, .75, { r: [-PI / 2, 0, 0], cast: false });
  const seat = k.sofa(-.3, -2.35, '#2f5d57', 2.1); seat.z += .0;
  k.soft(.42, .4, .13, k.mat({ map: fabric('#e9b25a') }), -1.12, .62, -2.42, { r: [-.3, .25, .1] }, .055); k.soft(.4, .38, .13, k.mat({ map: fabric('#c24a3a') }), .56, .6, -2.42, { r: [-.3, -.3, -.12] }, .055);
  // shelves with books
  k.box(1.15, 2.1, .3, wood, 2.55, 1.05, -D / 2 + .17); k.block(2.55, -D / 2 + .2, 1.2, .45);
  const cols = ['#e8623f', '#f1dcc0', '#2f5d57', '#e9b25a', '#7a2f3f', '#54738c']; for (let s = 0; s < 4; s++) { k.box(1.05, .43, .02, k.mat({ color: '#2c1810' }), 2.55, .33 + s * .5, -D / 2 + .325, { cast: false }); let x = 2.07; while (x < 2.95) { const w = rnd(.028, .06), h = rnd(.24, .38); if (random() < .1) { x += .12; continue; } k.box(w, h, .16, k.mat({ color: cols[random() * 6 | 0] }), x + w / 2, .13 + s * .5 + h / 2, -D / 2 + .34, { r: [0, 0, random() < .1 ? .12 : 0] }); x += w + .004; } }
  // kitchen corner
  k.box(.62, .9, 2.3, k.mat({ color: '#2f5d57' }), W / 2 - .33, .45, .75); k.box(.7, .05, 2.4, k.mat({ color: '#f3e6d8', roughness: .25 }), W / 2 - .34, .925, .75); k.block(W / 2 - .33, .75, .72, 2.4);
  k.cyl(.05, .045, .24, k.mat({ color: '#234a2c', roughness: .15 }), W / 2 - .35, 1.07, 0); k.cyl(.018, .025, .1, k.mat({ color: '#234a2c', roughness: .15 }), W / 2 - .35, 1.24, 0);
  for (const z of [.25, .42]) { const gl = new THREE.MeshPhysicalMaterial({ color: '#fff', transparent: true, opacity: .35, roughness: .05 }); k.add(new THREE.SphereGeometry(.045, 16, 12, 0, 7, .8), gl, W / 2 - .4, 1.09, z); k.cyl(.004, .004, .09, gl, W / 2 - .4, 1, z); k.cyl(.03, .03, .004, gl, W / 2 - .4, .953, z); }
  for (const z of [.2, 1.3]) { k.cyl(.005, .005, .75, brass, W / 2 - .4, H - .37, z); k.add(new THREE.SphereGeometry(.14, 24, 12, 0, 7, 0, PI / 2), k.mat({ color: '#e8623f', side: THREE.DoubleSide }), W / 2 - .4, 2.05, z); k.ball(.045, new THREE.MeshBasicMaterial({ color: '#ffe2b0' }), W / 2 - .4, 2.06, z, { cast: false }); }
  // floor lamp, frames, record player, plants
  k.cyl(.13, .14, .03, brass, -1.78, .015, -2.55); k.cyl(.012, .012, 1.55, brass, -1.78, .78, -2.55); k.cyl(.13, .21, .27, new THREE.MeshStandardMaterial({ color: '#ffe0b0', emissive: '#ffb765', emissiveIntensity: 1.1, side: THREE.DoubleSide }), -1.78, 1.62, -2.55, { cast: false }); k.colliders.push({ c: 1, x: -1.78, z: -2.55, r: .16 });
  const art = f => k.mat({ map: canvas(128, 160, f) }); const fr = (x, y, z, ry, w, h, f) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; k.g.add(g); k.box(w, h, .03, wood, 0, 0, 0, { to: g }); k.add(new THREE.PlaneGeometry(w - .06, h - .06), art(f), 0, 0, .017, { to: g, cast: false }); };
  fr(-W / 2 + .03, 1.65, -1, PI / 2, .6, .8, (x, w, h) => { x.fillStyle = '#f3e6d8'; x.fillRect(0, 0, w, h); x.fillStyle = '#e8623f'; x.beginPath(); x.arc(64, 60, 34, 0, 7); x.fill(); x.fillStyle = '#2f5d57'; x.fillRect(0, 104, w, 60); });
  fr(-W / 2 + .03, 1.65, -.2, PI / 2, .6, .8, (x, w, h) => { x.fillStyle = '#e9b25a'; x.fillRect(0, 0, w, h); x.strokeStyle = '#7a2f3f'; x.lineWidth = 7; for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(64, 150, 20 + i * 20, PI, 2 * PI); x.stroke(); } });
  fr(-W / 2 + .03, 1.65, .6, PI / 2, .6, .8, (x, w, h) => { x.fillStyle = '#7a2f3f'; x.fillRect(0, 0, w, h); x.fillStyle = '#f1dcc0'; x.beginPath(); x.ellipse(50, 70, 22, 40, -.4, 0, 7); x.ellipse(82, 84, 20, 38, .5, 0, 7); x.fill(); });
  k.box(.42, .55, 1.2, wood, -W / 2 + .24, .28, -.2); k.block(-W / 2 + .24, -.2, .5, 1.25); k.box(.34, .08, .42, k.mat({ color: '#c24a3a' }), -W / 2 + .25, .59, -.45); const rec = k.cyl(.15, .15, .008, k.mat({ color: '#111', roughness: .3 }), -W / 2 + .25, .637, -.45, {}, 40); k.box(.06, .001, .03, white, .04, .006, 0, { to: rec }); k.ticks.push((t, dt) => rec.rotation.y -= dt * 3.4);
  k.plant(-3.3, -2.6, 1.3); k.plant(-3.35, 1.6, 1); k.plant(1.75, -2.75, .9); k.plant(3.3, 2.65, 1.2);
  k.bulbs([-W / 2 + .1, 2.75, -D / 2 + .1], [W / 2 - .1, 2.75, -D / 2 + .1], 26, .3);
  k.g.add(new THREE.HemisphereLight('#ffdcc0', '#70402e', .75)); k.sun('#ffe0bd', 1.7, 2.6, 5.2, 4.2, q, 5.2); k.light('#ffac5e', 9, 6, -1.78, 1.75, -2.35); k.light('#ffb877', 6, 4.5, W / 2 - .5, 1.9, .75);
  return { kit: k, name: 'Home', seat, bounds: [-W / 2 + .3, W / 2 - .3, -D / 2 + .3, D / 2 - .3], spawn: [[-.5, .9], [1.1, .9]], env: ['#ffd9b0', '#8a4c38', '#3a1d18'], envI: .5, exposure: 1.05, maxDist: 6.5, game: 'meld' };
}

// ---------------------------------------------------------------- Beach
function beach(q) {
  const k = new Kit();
  k.sky([[0, '#35306b'], [.22, '#8a4a7d'], [.36, '#e8705c'], [.46, '#ffb35e'], [.5, '#ffe0a0'], [.505, '#c97a5e'], [1, '#c97a5e']], 90);
  const g = new THREE.PlaneGeometry(120, 60, 120, 60); g.rotateX(-PI / 2); const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i) + 23, d = Math.hypot(x, z); P.setZ(i, z); P.setY(i, z < -5.5 ? (z + 5.5) * .075 : d > 7 ? Math.min(2.4, (d - 7) * .07) * (.5 + .5 * sin(x * .3) * cos(z * .23)) : 0); } g.computeVertexNormals();
  k.add(g, k.mat({ map: canvas(512, 512, (x, w, h) => { x.fillStyle = '#e8bd8c'; x.fillRect(0, 0, w, h); noise(x, w, h, 26000, .3, ['#fff1d6', '#a87850', '#c99a6c']); x.globalAlpha = .1; x.strokeStyle = '#8a5a3a'; x.lineWidth = 5; for (let i = 0; i < 14; i++) { x.beginPath(); for (let j = 0; j <= 512; j += 16) x.lineTo(j, i * 38 + 7 * sin(j / 512 * 4 * PI + i)); x.stroke(); } x.globalAlpha = 1; }, [24, 12]), roughness: 1 }), 0, 0, 0, { cast: false });
  // sea
  const u = { t: { value: 0 } }, sea = new THREE.Mesh(new THREE.PlaneGeometry(170, 80, 120, 70).rotateX(-PI / 2).translate(0, -.16, -46), new THREE.ShaderMaterial({ uniforms: u, transparent: true,
    vertexShader: `uniform float t; varying vec3 w; varying float h; void main(){ vec3 p=position; float s=smoothstep(-6.,-14.,p.z); h=sin(p.z*.9+t*1.1+sin(p.x*.25))*.5+sin(p.x*.6-t*.8+p.z*.3)*.5; p.y+=h*.13*(.25+s)+sin(t*.55)*.05; w=p; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `uniform float t; varying vec3 w; varying float h; float n(vec2 p){return sin(p.x*3.1+sin(p.y*2.3+t))*sin(p.y*4.7-t*1.3+sin(p.x*1.9));}
      void main(){ float d=clamp((-w.z-6.)/45.,0.,1.); vec3 c=mix(vec3(.10,.40,.42),vec3(.33,.15,.30),d); float g=pow(max(0.,1.-abs(w.x+14.*(-w.z-6.)/60.)/(2.+(-w.z)*.16)),2.); float r=n(w.xz*vec2(.9,2.2)); c+=vec3(1.,.55,.25)*g*smoothstep(-.1,.8,r)*1.1; c+=vec3(1.,.5,.35)*.22*(h*.5+.5); 
      float shore=-w.z-7.2+sin(w.x*.7+t*.3)*.35+sin(t*.55)*.8; float f=smoothstep(.45,.0,abs(shore+n(w.xz*2.)*.14)); c=mix(c,vec3(1.,.92,.84),f*.85); float a=smoothstep(-.3,.5,shore); gl_FragColor=vec4(c,max(a*.92,f*.8)); #include <colorspace_fragment>
      }`.replace('#include', '\n#include') })); k.g.add(sea);
  k.ticks.push(t => u.t.value = t);
  const sunM = new THREE.Mesh(new THREE.CircleGeometry(4.6, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcf7a').multiplyScalar(2.2), fog: false })); sunM.position.set(-14, 3.4, -80); k.g.add(sunM);
  // palms
  const trunk = k.mat({ color: '#8a5f40' }), leaf = k.mat({ color: '#3c7048', side: THREE.DoubleSide, roughness: .5 });
  const fg = new THREE.PlaneGeometry(.55, 2.5, 6, 12), fp = fg.attributes.position; for (let i = 0; i < fp.count; i++) { const t = fp.getY(i) / 2.5 + .5, x = fp.getX(i) * 2; fp.setXYZ(i, fp.getX(i) * sin(PI * Math.min(1, t * .95 + .05)) * (1 + .3 * (i % 7 % 2)), .5 * sin(t * 2.2) - t * t * 1.1 - Math.abs(x) * .22, t * 2.3); } fg.computeVertexNormals();
  const palm = (x, z, h, lean) => { const pts = []; for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector3(x + lean * (i / 8) ** 2, h * i / 8, z)); const c = new THREE.CatmullRomCurve3(pts); for (let i = 0; i < 22; i++) { const p = c.getPoint(i / 21); k.cyl(.085, .115, h / 21 * 1.1, trunk, p.x, p.y, p.z, { r: [0, 0, -lean * i / 21 * .3] }, 9); } const top = new THREE.Group(); top.position.copy(pts[8]); k.g.add(top); for (let i = 0; i < 12; i++) { const m = k.add(fg, leaf, 0, 0, 0, { to: top }); m.rotation.set(rnd(-.2, .35), i * PI / 6 + rnd(-.1, .1), 0, 'YXZ'); } for (let i = 0; i < 3; i++) k.ball(.11, trunk, sin(i * 2.1) * .15, -.12, cos(i * 2.1) * .15, { to: top }); k.ticks.push(t => { top.rotation.z = .03 * sin(t * .9 + x); top.rotation.x = .03 * sin(t * .7 + z); }); k.colliders.push({ c: 1, x, z, r: .25 }); };
  palm(-4.6, -2.6, 4.6, 1.3); palm(4.9, -1.8, 5.3, -1.1); palm(5.7, 2.4, 4.2, .8); palm(-5.6, 2.2, 5, -.9);
  // log seat, blanket, fire
  k.cyl(.24, .26, 2.3, k.mat({ map: planks('#8a5f42', .05, [1, 3]) }), 0, .2, -3.0, { r: [0, 0, PI / 2] }); k.block(0, -3.05, 2.4, .5);
  k.soft(1.4, .05, .62, k.mat({ map: canvas(128, 128, (x, w) => { ['#e8623f', '#f3e6d8', '#e9b25a', '#2f7a78'].forEach((c, i) => { for (let j = 0; j < 4; j++) { x.fillStyle = c; x.fillRect((i + j * 4) * 8, 0, 8, w); } }); }, [2, 2]) }), 0, .44, -3.0, {}, .02);
  const fx = 2.35, fz = .1; for (let i = 0; i < 11; i++) k.ball(rnd(.07, .11), k.mat({ color: '#7d7069' }), fx + .36 * sin(i * .571), .05, fz + .36 * cos(i * .571)); for (let i = 0; i < 5; i++) k.cyl(.035, .04, .5, k.mat({ color: '#4a2c1c' }), fx + .08 * sin(i * 1.25), .17, fz + .08 * cos(i * 1.25), { r: [cos(i * 1.25) * .75, 0, -sin(i * 1.25) * .75] }); k.colliders.push({ c: 1, x: fx, z: fz, r: .55 });
  const fm = i => new THREE.MeshBasicMaterial({ color: new THREE.Color(['#ff6a2a', '#ffb13d', '#fff0a8'][i % 3]).multiplyScalar(1.5), transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false }), fl = []; for (let i = 0; i < 16; i++) fl.push(k.add(new THREE.SphereGeometry(.09, 8, 6), fm(i), 0, 0, 0, { cast: false }));
  const fire = k.light('#ff8a3d', 9, 6.5, fx, .7, fz); k.ticks.push(t => { fl.forEach((m, i) => { const a = (t * .9 + i / 16) % 1; m.position.set(fx + sin(i * 5 + t * 2) * .09 * (1 - a), .16 + a * .75, fz + cos(i * 7 + t * 1.7) * .09 * (1 - a)); m.scale.set((1 - a) * 1.2, (1 - a) * 2, (1 - a) * 1.2); }); fire.intensity = 8 + 2 * sin(t * 11) + 1.4 * sin(t * 17.3); });
  // surfboard, umbrella
  const sb = k.add(new THREE.SphereGeometry(1, 24, 16), k.mat({ color: '#e8623f', roughness: .3 }), -2.9, .92, -3.4, { r: [-.16, .4, .1] }); sb.scale.set(.27, 1, .035); k.colliders.push({ c: 1, x: -2.9, z: -3.4, r: .3 });
  k.g.add(new THREE.HemisphereLight('#ffc9a0', '#b5705a', 1.15)); k.sun('#ffb070', 3.1, -5, 4.2, -5.5, q); const fill = new THREE.DirectionalLight('#ffc4a8', 1.9); fill.position.set(3, 3, 6); k.g.add(fill);
  return { kit: k, name: 'Beach', seat: { x: 0, z: -2.88, yaw: 0, h: .47 }, bounds: [-4.6, 4.6, -4.6, 4.2], spawn: [[-.7, 0], [.7, 0]], env: ['#ffb978', '#d9785e', '#6a3a4a'], envI: .8, exposure: 1.05, fog: ['#ffb07a', 30, 95], maxDist: 8, game: 'shells' };
}

// ---------------------------------------------------------------- Rooftop
function rooftop(q) {
  const k = new Kit(), W = 9, D = 7.4;
  k.sky([[0, '#0a0c24'], [.3, '#1d1a45'], [.42, '#53305f'], [.49, '#c2605c'], [.52, '#f09a5c'], [.54, '#3a2040'], [1, '#140d20']], 90);
  const st = new THREE.BufferGeometry(), sp = []; for (let i = 0; i < 420; i++) { const a = rnd(0, 2 * PI), e = rnd(.2, 1.45); sp.push(80 * cos(e) * sin(a), 80 * sin(e), 80 * cos(e) * cos(a)); } st.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); k.g.add(new THREE.Points(st, new THREE.PointsMaterial({ color: '#fff3dd', size: 1.7, sizeAttenuation: false, transparent: true, opacity: .8 })));
  const moon = k.ball(2.6, new THREE.MeshBasicMaterial({ color: '#fff0d8' }), 34, 34, -58, { cast: false }); moon.receiveShadow = false;
  skyline(k, 20, 60, -19, [0, 2 * PI], 150);
  k.add(new THREE.PlaneGeometry(W, D), k.mat({ map: planks('#7b5540', .045, [3.2, 2.6]), roughness: .6 }), 0, 0, 0, { r: [-PI / 2, 0, 0], cast: false });
  const wall = k.mat({ color: '#6a3f3d' }), cap = k.mat({ color: '#e0c3a4' }); for (const [w, d, x, z] of [[W + .3, .2, 0, -D / 2], [W + .3, .2, 0, D / 2], [.2, D, -W / 2, 0], [.2, D, W / 2, 0]]) { k.box(w, .55, d, wall, x, .275, z); k.box(w + .06, .06, d + .08, cap, x, .58, z); }
  // light-up dance floor
  const tiles = [], tc = ['#e8623f', '#f1b04c', '#3f9a92', '#d8486a']; for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) { const m = new THREE.MeshStandardMaterial({ color: '#271a24', emissive: tc[(i + j * 2) % 4], emissiveIntensity: .3, roughness: .25 }); k.box(.55, .03, .55, m, (i - 2.5) * .58, .005, .5 + (j - 2) * .58, { cast: false }); tiles.push(m); }
  const s = { beat: 0 }; k.ticks.push((t, dt) => { s.beat = Math.max(0, s.beat - dt * 3); tiles.forEach((m, i) => m.emissiveIntensity = .12 + .24 * (.5 + .5 * sin(t * 1.3 + i * 1.7)) + s.beat * .8 * ((i * 7 + (s.n || 0)) % 3 === 0)); });
  const seat = k.sofa(0, -2.75, '#a8443a', 2.0);
  const post = k.mat({ color: '#2c1c1c' }), C = [[-W / 2 + .2, -D / 2 + .2], [W / 2 - .2, -D / 2 + .2], [W / 2 - .2, D / 2 - .2], [-W / 2 + .2, D / 2 - .2]]; C.forEach(([x, z]) => k.cyl(.035, .035, 3, post, x, 1.5, z)); C.forEach(([x, z], i) => { const [a, b] = C[(i + 1) % 4]; k.bulbs([x, 2.95, z], [a, 2.95, b], 20); }); k.bulbs([C[0][0], 2.95, C[0][1]], [C[2][0], 2.95, C[2][1]], 26, .4); k.bulbs([C[1][0], 2.95, C[1][1]], [C[3][0], 2.95, C[3][1]], 26, .4);
  // bar and planters
  const wood = k.mat({ map: planks('#5b3424', .04, [2, 1]) }); k.box(.6, 1.02, 2, wood, 3.85, .51, -1); k.box(.75, .05, 2.15, k.mat({ color: '#e0c3a4', roughness: .3 }), 3.85, 1.05, -1); k.block(3.85, -1, .8, 2.2);
  ['#234a2c', '#7a2f3f', '#c79a52', '#2f5d57'].forEach((c, i) => { const m = k.mat({ color: c, roughness: .12 }); k.cyl(.04, .04, .22, m, 3.95, 1.185, -1.7 + i * .17); k.cyl(.014, .025, .1, m, 3.95, 1.34, -1.7 + i * .17); });
  k.plant(-3.9, -3.1, 1.4); k.plant(-3.9, 0, 1.2); k.plant(-3.9, 3, 1.4); k.plant(3.9, 3, 1.4); k.plant(1.75, -3.1, 1.1); k.plant(-1.75, -3.1, 1.1);
  k.g.add(new THREE.HemisphereLight('#c9a2c0', '#6a3a34', .95)); k.sun('#ffd2a6', 1.9, 2.5, 6, 4.5, q, 6); k.light('#ffb469', 12, 7, 0, 2.5, -1.6); k.light('#ff8a6a', 6, 6, -3, 2.3, 2);
  return { kit: k, name: 'Rooftop', seat, bounds: [-W / 2 + .35, W / 2 - .35, -D / 2 + .35, D / 2 - .35], spawn: [[-.75, .6], [.75, .6]], env: ['#e8a07a', '#5a3560', '#1d1428'], envI: .55, exposure: 1.1, maxDist: 7, game: 'dance', pulse: n => { s.beat = 1; s.n = n; } };
}

export const PLACES = { rooftop, home, beach };

/** Soft studio reflections matching the location's colours. */
export function environment(renderer, [top, mid, low]) {
  const s = new THREE.Scene(), g = new THREE.SphereGeometry(10, 16, 12), c = [], P = g.attributes.position, a = new THREE.Color(top), b = new THREE.Color(mid), d = new THREE.Color(low), o = new THREE.Color();
  for (let i = 0; i < P.count; i++) { const y = P.getY(i) / 10; o.copy(b).lerp(y > 0 ? a : d, Math.abs(y)); c.push(o.r, o.g, o.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  for (const [x, y, z, w] of [[4, 5, 4, 3], [-6, 3, 1, 2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4e6').multiplyScalar(6), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); }
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .03); p.dispose(); g.dispose(); return t;
}
