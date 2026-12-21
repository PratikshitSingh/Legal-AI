import * as THREE from '../vendor/three.module.min.js';
import { Human, DEFAULTS, loadManifest, preload } from './human.js';
import { Rig, clamp, lerp, ease } from './rig.js';
import { PAIR, HOLD, SOLO } from './motions.js';
import { PLACES, environment } from './scenes.js';
import { creator, $, el } from './ui.js';
import { audio } from './audio.js';
import { MINI } from './minigames.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), { sin, cos, PI, random } = Math;
const pick = a => a[random() * a.length | 0], angDiff = a => Math.atan2(sin(a), cos(a)), clone = o => JSON.parse(JSON.stringify(o));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('datenight.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('datenight.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };

// ---------------------------------------------------------------- state
const touch = matchMedia('(pointer:coarse)').matches, small = touch || Math.min(innerWidth, innerHeight) < 500;
document.body.classList.toggle('touch', touch);
const saved = store.get('couple');
const G = {
  cfgs: saved?.length === 2 ? saved.map(c => ({ ...clone(DEFAULTS[c.sex] || DEFAULTS.female), ...c, age: clamp(+c.age || 25, 21, 70), height: clamp(+c.height || 170, 145, 205) })) : [clone(DEFAULTS.female), clone(DEFAULTS.male)],
  love: store.get('love', 10), bots: store.get('bots', [false, false]), mode: 'title', people: [], place: null, pair: null, hold: false, ask: null, t: 0, recent: [], mini: null,
};
const LEVELS = [[0, 'Just met'], [15, 'Crushing'], [35, 'Dating'], [60, 'In love'], [85, 'Soulmates']];
const level = () => LEVELS.filter(l => G.love >= l[0]).length - 1;

const SOLO_MENU = [['roast', 'Roast them'], ['compliment', 'Compliment'], ['blowkiss', 'Blow a kiss'], ['wave', 'Wave'], ['groove', 'Dance']];
const PAIR_MENU = [['hold', 'Hold hands'], ['hug', 'Hug'], ['backhug', 'Hug from behind'], ['cheek', 'Kiss on the cheek'], ['kiss', 'Kiss'], ['face', 'Caress their face'], ['dance', 'Slow dance'], ['cuddle', 'Cuddle up'], ['five', 'High five']];
const ASKS = { hold: 'wants to hold hands', hug: 'wants a hug', backhug: 'wants to hug you from behind', cheek: 'wants to kiss your cheek', kiss: 'wants to kiss you', face: 'wants to caress your face', dance: 'asks you to dance', cuddle: 'wants to cuddle', five: 'wants a high five' };
const ROASTS = ['You load the dishwasher like a damn raccoon.', 'Your playlist is a cry for help.', 'You snore like a dying chainsaw, babe.', "You'd lose a fight with a fitted sheet. Again.", 'Bloody hell, did you get dressed in the dark?', "You're the reason shampoo has instructions.", 'I have seen toast with more rizz.', 'You text back like a government office.', 'You park like an absolute dumbass.', 'Your cooking set off a smoke alarm next door.', 'You dance like the floor owes you money.', "You're a pain in my ass. My favourite one, though.", 'You take longer to get ready than a damn space launch.'];
const NICE = ['You look unreal tonight.', 'I like who I am around you.', 'Your laugh fixes my whole day.', "You're my favourite notification.", 'I would share my fries with you.', "I'd pick you again. Every time.", 'You make boring errands fun.', 'How are you this easy to talk to?', "You've got the kindest eyes."];
const BACK = { good: ['Okay, that was good.', 'Rude. Accurate, but rude.', 'Ha! You absolute menace.', 'I hate that I laughed.'], bad: ['Ouch. Too far.', 'Wow. Okay then.', "You're sleeping on the couch."], nice: ['Stop it. No, keep going.', 'You are such a sap.', "Now I'm blushing."], no: ['Not right now.', 'Maybe later?', 'Slow down, hotshot.', 'Buy me dinner first.'], five: ['Nailed it!'] };

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
let dpr = Math.min(devicePixelRatio, small ? 1.6 : 2);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, .05, 220);
const resize = () => { renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.fov = cam.aspect < .8 ? 52 : 38; };
addEventListener('resize', resize); resize();

const crateMat = new THREE.MeshStandardMaterial({ color: '#a8713f', roughness: .8 }), crate = new THREE.Group();
for (const [w, h, d, x, y, z] of [[.5, .9, .5, 0, .45, 0], [.54, .12, .54, 0, .94, 0], [.54, .12, .54, 0, .06, 0], [.08, .9, .54, .23, .5, 0], [.08, .9, .54, -.23, .5, 0]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), crateMat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; crate.add(m); }
crate.visible = false; scene.add(crate);

let envT;
function setPlace(id) {
  if (G.mini) endMini(); stopPair(true); setHold(false); G.ask = null;
  if (G.place) { scene.remove(G.place.kit.g); G.place.kit.dispose(); }
  const p = G.place = PLACES[id](small ? 1024 : 2048); G.placeId = id; scene.add(p.kit.g);
  envT?.dispose(); envT = environment(renderer, p.env); scene.environment = envT.texture; scene.environmentIntensity = p.envI; renderer.toneMappingExposure = p.exposure;
  scene.fog = p.fog ? new THREE.Fog(...p.fog) : null; scene.background = new THREE.Color('#1a0d16');
  G.people.forEach((r, i) => { r.pos.set(p.spawn[i][0], 0, p.spawn[i][1]); r.yaw = i ? -.7 : .7; r.speed = 0; r.goal = null; r.freeFeet = true; r.first = true; r.motion = null; });
  view.yaw = 0; view.pitch = .13; view.user = 0; audio.play(id); store.set('place', id); drawTop();
}

// ---------------------------------------------------------------- input: two players, any mix of keyboard and touch
const KEYS = [{ KeyW: 'u', KeyS: 'd', KeyA: 'l', KeyD: 'r', KeyE: 'ok', KeyQ: 'no' }, { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r', Enter: 'ok', ShiftRight: 'no', Backspace: 'no' }];
const input = [0, 1].map(() => ({ u: 0, d: 0, l: 0, r: 0, x: 0, y: 0 }));
const solo = () => G.bots[0] || G.bots[1], human1 = () => G.bots[0] ? 1 : 0;
function route(code) {
  for (const i of [0, 1]) if (KEYS[i][code]) return [solo() ? human1() : i, KEYS[i][code]];
}
const typing = e => /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type === 'text';
addEventListener('keydown', e => {
  if (typing(e) || G.mode !== 'date' || e.metaKey || e.ctrlKey) return; const k = route(e.code); if (!k) return; e.preventDefault(); if (e.repeat) return;
  document.activeElement?.blur?.(); input[k[0]][k[1]] = 1; press(...k);
});
addEventListener('keyup', e => { const k = route(e.code); if (k) input[k[0]][k[1]] = 0; });
addEventListener('blur', () => input.forEach(i => Object.keys(i).forEach(k => i[k] = 0)));
const DIR = { l: 0, d: 1, u: 2, r: 3 };
function press(i, k) {
  audio.start();
  if (G.mini) { G.mini.press?.(i, k in DIR ? DIR[k] : k); return; }
  if (G.ask && G.ask.to === i) { if (k === 'ok') return answer(true); if (k === 'no') return answer(false); }
  const m = menus[i];
  if (m.open) {
    if (k === 'u' || k === 'd') { m.at = (m.at + (k === 'u' ? -1 : 1) + m.items.length) % m.items.length; audio.fx('tap'); drawSide(i); }
    if (k === 'ok') choose(i, m.items[m.at][0]); if (k === 'no') { m.open = false; drawSide(i); }
    return;
  }
  if (k === 'ok') openMenu(i);
  if (k === 'no') { if (G.pair) stopPair(); else if (G.hold) setHold(false); else if (G.people[i].motion) idle(i); }
}

const view = { yaw: 0, pitch: .13, dist: 4, user: 0, tgt: V(0, 1.1, 0), zoom: 1, drag: null };
$('view').addEventListener('pointerdown', e => { view.drag = [e.pointerId, e.clientX, e.clientY]; $('view').setPointerCapture(e.pointerId); audio.start(); });
$('view').addEventListener('pointermove', e => { if (view.drag?.[0] !== e.pointerId) return; const s = 5 / Math.min(innerWidth, 900); view.yaw -= (e.clientX - view.drag[1]) * s; view.pitch = clamp(view.pitch + (e.clientY - view.drag[2]) * s * .6, -.08, .9); view.drag = [e.pointerId, e.clientX, e.clientY]; view.user = 6; });
for (const n of ['pointerup', 'pointercancel']) $('view').addEventListener(n, () => view.drag = null);
$('view').addEventListener('wheel', e => { e.preventDefault(); view.zoom = clamp(view.zoom * Math.exp(e.deltaY * .001), .45, 1.7); }, { passive: false });

// ---------------------------------------------------------------- HUD
const menus = [0, 1].map(() => ({ open: false, at: 0, items: [] }));
function openMenu(i) {
  if (G.pair || G.ask) return; const m = menus[i]; m.items = [...PAIR_MENU, ...SOLO_MENU]; m.open = true; m.at = 0;
  if (G.hold) m.items = [['hold', 'Let go'], ...m.items.slice(1)]; audio.fx('tap'); drawSide(i);
}
const name = i => G.cfgs[i].name;
function keyHint(i) {
  const s = solo(), k = el('span', 'keys'), a = (...t) => t.forEach(q => k.append(q.length < 6 && q !== ' ' ? el('kbd', '', q) : q));
  if (G.pair) a(i ? 'Shift' : 'Q', ' to stop'); else if (i && !s) a('Arrows move  ', 'Enter', ' actions'); else a('WASD', ' move  ', 'E', ' actions'); return k;
}
function drawSide(i) {
  const s = $('p' + i), m = menus[i], bot = G.bots[i]; s.replaceChildren(); if (G.mini && !G.mini.walk) return;
  if (G.ask?.to === i && !bot) {
    const a = el('div', 'ask'), d = el('div'), y = el('button', '', 'Yes'), n = el('button', '', 'No'); a.append(el('p', '', `${name(1 - i)} ${ASKS[G.ask.kind]}`));
    if (!touch) { y.append(' ', el('kbd', '', i && !solo() ? 'Enter' : 'E')); n.append(' ', el('kbd', '', i && !solo() ? 'Shift' : 'Q')); } y.onclick = () => answer(true); n.onclick = () => answer(false); d.append(y, n); a.append(d); s.append(a);
  } else if (m.open) {
    const w = el('div', 'menu'); m.items.forEach(([id, label], j) => { if (j === 9) w.append(el('hr')); const b = el('button', j === m.at ? 'on' : '', label); b.onclick = () => choose(i, id); w.append(b); }); s.append(w); w.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }
  const t = el('div', 'tag'); t.append(el('b', '', name(i))); if (G.ask?.from === i) t.append('Waiting for an answer'); else if (bot) t.append('Played by the computer'); else t.append(keyHint(i)); s.append(t);
  if (touch && !bot) {
    const p = el('div', 'pad'), st = el('div', 'stick'), n = el('i'), b = el('button', 'act', G.pair ? 'Stop' : m.open ? 'Close' : 'Do'); st.append(n);
    const mv = e => { const r = st.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1, l = Math.max(1, Math.hypot(x, y)); input[i].x = x / l; input[i].y = y / l; n.style.transform = `translate(${x / l * 34}px,${y / l * 34}px)`; };
    st.onpointerdown = e => { st.setPointerCapture(e.pointerId); audio.start(); mv(e); }; st.onpointermove = e => st.hasPointerCapture(e.pointerId) && mv(e); st.onpointerup = st.onpointercancel = () => { input[i].x = input[i].y = 0; n.style.transform = ''; };
    b.onclick = () => { audio.start(); if (G.pair) stopPair(); else if (m.open) { m.open = false; drawSide(i); } else openMenu(i); }; p.append(st, ...(G.mini ? [] : [b])); s.append(p);
  }
}
const drawSides = () => { drawSide(0); drawSide(1); };
function drawTop() {
  $('places').replaceChildren(...Object.entries({ rooftop: 'Rooftop', home: 'Home', beach: 'Beach' }).map(([id, n]) => { const b = el('button', '', n); b.setAttribute('aria-pressed', id === G.placeId); b.onclick = () => { if (id !== G.placeId) { setPlace(id); drawSides(); } }; return b; }));
  $('play').textContent = G.mini ? 'Quit game' : MINI[G.place?.game]?.name || 'Play'; $('lovename').textContent = LEVELS[level()][1]; $('lovebar').style.width = Math.max(3, G.love) + '%';
}
let noteT; const note = (s, d = 2.4) => { $('note').textContent = s; $('note').classList.add('on'); clearTimeout(noteT); noteT = setTimeout(() => $('note').classList.remove('on'), d * 1000); };
function love(n, key) {
  if (G.mode !== 'date') return;
  const now = G.t; G.recent = G.recent.filter(r => now - r[1] < 45); const rep = G.recent.filter(r => r[0] === key).length; G.recent.push([key, now]);
  const a = level(); G.love = clamp(G.love + (n > 0 ? n / (1 + rep) : n), 0, 100); store.set('love', G.love); if (level() > a) { note(`You two: ${LEVELS[level()][1].toLowerCase()}`, 3.5); audio.fx('win'); } drawTop();
}

// floating things above heads
const bubs = [null, null], hearts = [], hold2 = $('bubbles');
function say(i, text, d = 2.8) { bubs[i]?.e.remove(); const e = el('div', 'bub', text); hold2.append(e); bubs[i] = { e, t: d }; }
function burst(n = 8) { for (let j = 0; j < n; j++) { const e = el('div', 'heart'); hold2.append(e); hearts.push({ e, t: -j * .09, x: (random() - .5) * 120, s: .6 + random() * .8, w: random() * 6 }); } }
const _p = V(), scr = v => { _p.copy(v).project(cam); return [(_p.x * .5 + .5) * innerWidth, (-_p.y * .5 + .5) * innerHeight, _p.z < 1]; };
function floats(dt) {
  const pos = bubs.map((b, i) => { if (!b) return; b.t -= dt; if (b.t < 0) { b.e.remove(); bubs[i] = null; return; } const r = G.people[i], [x, y] = scr(r.bonePos('Head').add(V(0, .3, 0))); return [x, y, b.e.offsetWidth, b.e.offsetHeight]; });
  if (pos[0] && pos[1] && Math.abs(pos[0][0] - pos[1][0]) < (pos[0][2] + pos[1][2]) / 2 + 8) pos[1][1] -= pos[0][3] + 10;
  pos.forEach((p, i) => { if (p) bubs[i].e.style.transform = `translate(${clamp(p[0] - p[2] / 2, 8, innerWidth - p[2] - 8)}px,${clamp(p[1] - p[3], 70, innerHeight - p[3] - 8)}px)`; });
  if (hearts.length) { const [x, y] = scr(G.people[0].bonePos('Head').add(G.people[1].bonePos('Head')).multiplyScalar(.5).add(V(0, .2, 0))); for (let i = hearts.length; i--;) { const h = hearts[i]; h.t += dt; const q = h.t / 1.9; if (q > 1) { h.e.remove(); hearts.splice(i, 1); continue; } h.e.style.opacity = q < 0 ? 0 : 1 - q * q; h.e.style.transform = `translate(${x - 11 + h.x * Math.sqrt(Math.max(0, q)) + 8 * sin(h.t * 5 + h.w)}px,${y - 170 * q}px) scale(${h.s})`; } }
}

// ---------------------------------------------------------------- actions
const idle = (i, b = .45) => { const r = G.people[i]; if (r.motion) r.play(null, b); };
function setHold(on) {
  if (G.hold === on) return; G.hold = on; const [a, b] = G.people;
  if (!on) { idle(0); idle(1); return; }
  const mid = a.pos.clone().add(b.pos).multiplyScalar(.5), yaw = view.yaw + 0; G.heading = yaw; G.center = mid;
  // whoever is already on the left of the shared heading stays there
  G.leftOne = (a.pos.x - b.pos.x) * cos(yaw) - (a.pos.z - b.pos.z) * sin(yaw) > 0 ? 1 : 0;   // the one whose left hand is held stands on the right side
  [0, 1].forEach(i => G.people[i].play(HOLD, .7, { o: G.people[1 - i], left: i === G.leftOne }));
}
function choose(i, id) {
  menus[i].open = false; const r = G.people[i], o = 1 - i;
  if (id === 'hold' && G.hold) { setHold(false); drawSides(); return; }
  if (PAIR[id] || id === 'hold') {
    if (G.ask || G.pair) { drawSides(); return; }
    G.ask = { from: i, to: o, kind: id, t: 0, wait: 1.1 + random() * .8 }; audio.fx('ask'); drawSides(); return;
  }
  if (id === 'roast' || id === 'compliment') {
    if (G.hold) setHold(false); const good = id === 'compliment' ? 'nice' : random() < .62 + G.love / 400 ? 'good' : 'bad';
    say(i, pick(id === 'roast' ? ROASTS : NICE), 3.4); r.play(id === 'roast' ? SOLO.roast : SOLO.talk, .3);
    setTimeout(() => { if (G.pair || G.mini || G.mode !== 'date') return; const q = G.people[o]; q.play({ nice: SOLO.shy, good: SOLO.laugh, bad: SOLO.ouch }[good], .35); say(o, pick(BACK[good]), 2.6); love({ nice: 3, good: 3, bad: -2 }[good], id); if (good !== 'bad') burst(4); }, 1900);
  } else { if (G.hold) setHold(false); r.play(SOLO[id], .35, { bpm: 90 }); if (id === 'blowkiss') setTimeout(() => { audio.fx('kiss'); burst(6); love(2, id); if (!G.people[o].motion && !G.pair) G.people[o].play(SOLO.shy, .4); }, 1150); }
  drawSides();
}
function answer(yes) {
  const a = G.ask; if (!a) return; G.ask = null;
  if (!yes) { audio.fx('no'); say(a.to, pick(BACK.no), 2.2); if (!G.hold) G.people[a.to].play(SOLO.shake, .3); drawSides(); return; }
  audio.fx('yes'); if (a.kind === 'hold') { setHold(true); love(3, 'hold'); burst(4); drawSides(); return; }
  startPair(a.kind, a.from);
}
/** Walk both people to where the action needs them, then start it. */
function startPair(kind, lead) {
  setHold(false); const M = PAIR[kind], A = G.people[lead], B = G.people[1 - lead], mh = r => r.d.mouthY + r.h.soleDrop;
  let da = mh(A), db = mh(B); const raw = Math.abs(da - db), low = da < db ? A : B, box = ['hug', 'backhug', 'kiss', 'cheek'].includes(kind) && raw > .27 ? Math.min(.5, raw - .13) : 0;
  const P = G.pair = { kind, M, A, B, lead, box, low, state: 'go', t: 0, diff: raw - box, tallA: da > db, twirl: 0 };
  menus.forEach(m => m.open = false); idle(0); idle(1);
  if (M.seat) {
    const s = G.place.seat, c = cos(s.yaw), n = sin(s.yaw), at = x => ({ x: s.x + x * c, z: s.z - x * n, yaw: s.yaw });
    // the lower-voiced default: whoever is taller puts an arm around the other
    P.left = P.tallA ? A : B; const gap = .19 + (P.left.d.shY - 1.3) * .1; P.left.goal = { ...at(-gap), out: .62 }; (P.left === A ? B : A).goal = { ...at(gap + .02), out: .62 };
  } else {
    const d = V(B.pos.x - A.pos.x, 0, B.pos.z - A.pos.z); if (d.lengthSq() < 1e-4) d.set(1, 0, 0); d.normalize(); let yaw = Math.atan2(d.x, d.z);
    if (M.behind) yaw = B.yaw; const [x0, x1, z0, z1] = G.place.bounds, g = M.gap(A, B), m = A.pos.clone().lerp(B.pos, M.behind ? 1 : .5); m.x = clamp(m.x, x0 + .6, x1 - .6); m.z = clamp(m.z, z0 + .6, z1 - .6);
    // step away from furniture
    const free = q => !G.place.kit.colliders.some(c => hits(c, q, .55)); if (!free(m)) { let best; for (let i = 0; i < 90 && !best; i++) { const q = V(m.x + sin(i * 2.4) * i * .04, 0, m.z + cos(i * 2.4) * i * .04); if (q.x > x0 + .5 && q.x < x1 - .5 && q.z > z0 + .5 && q.z < z1 - .5 && free(q)) best = q; } if (best) m.copy(best); }
    P.mid = m; P.yaw = yaw; P.gap = g; placePair(P, true);
  }
  drawSides();
}
function placePair(P, goal) {
  const f = V(sin(P.yaw), 0, cos(P.yaw)), s = V(cos(P.yaw), 0, -sin(P.yaw)), M = P.M, off = (M.offset || 0) / 2, set = (r, x, z, yaw) => { if (goal) r.goal = { x, z, yaw }; else { r.pos.x = x; r.pos.z = z; r.yaw = yaw; } };
  const g = P.gap / 2; set(P.A, P.mid.x - f.x * g + s.x * off, P.mid.z - f.z * g + s.z * off, P.yaw);
  if (M.behind) set(P.B, P.mid.x + f.x * g, P.mid.z + f.z * g, P.yaw); else set(P.B, P.mid.x + f.x * (g + P.twirl * .1) - s.x * off, P.mid.z + f.z * (g + P.twirl * .1) - s.z * off, P.yaw + PI + (P.spinYaw || 0));
}
function stepPair(dt) {
  const P = G.pair; if (!P) return; P.t += dt; const { A, B, M } = P;
  if (P.state === 'go') {
    if ((A.goal?.done && B.goal?.done) || P.t > 7) {
      for (const r of [A, B]) { r.pos.x = r.goal.x; r.pos.z = r.goal.z; r.yaw = r.goal.yaw; r.goal = null; r.speed = 0; r.freeFeet = true; }
      P.state = 'on'; P.t = 0; P.data = [A, B].map((r, i) => ({ o: i ? A : B, lead: !i, tall: P.tallA === !i, diff: P.diff, twirl: 0, left: r === P.left, seat: G.place.seat })); A.play(M, M.seat ? .8 : .5, P.data[0]); B.play(M, M.seat ? .8 : .5, P.data[1]);
      if (P.kind === 'dance') { A.stepTime = B.stepTime = .3; A.stepAt = B.stepAt = .05; }
    }
    return;
  }
  const t = P.t; if (P.box) { const k = ease(t / .45); P.low.crate = P.box * k; crate.visible = true; crate.scale.set(1, P.box * k + .001, 1); crate.position.set(P.low.pos.x, 0, P.low.pos.z); crate.rotation.y = P.low.yaw; }
  const once = (n, at, f) => { if (t > at && !P[n]) { P[n] = 1; f(); } };
  if (P.kind === 'dance') { P.yaw += dt * .32 * ease(t / 1.5); const c = (t % 8) - 4.6; P.twirl = c > 0 ? ease(c / .5) * (1 - ease((c - 1.9) / .6)) : 0; P.spinYaw = c > .25 ? 2 * PI * ease((c - .25) / 1.8) : 0; P.data[0].twirl = P.data[1].twirl = P.twirl; P.data[0].baseSide = V(cos(P.yaw), 0, -sin(P.yaw)); placePair(P); B.stepTime = P.twirl > .1 ? .16 : .3; }
  if (G.mode === 'title') return;
  if (P.kind === 'kiss') once('s', 1.75, () => { audio.fx('kiss'); burst(12); }); if (P.kind === 'cheek') once('s', 1.35, () => { audio.fx('kiss'); burst(6); }); if (P.kind === 'five') once('s', .5, () => { audio.fx('clap'); burst(3); });
  if (['hug', 'backhug', 'cuddle', 'dance', 'face'].includes(P.kind)) once('s', 1.6, () => burst(6));
  once('l', Math.min(1.8, M.time * .7), () => love(M.love, P.kind));
  if (t > M.time) stopPair();
}
function stopPair(now) {
  const P = G.pair; if (!P) return; G.pair = null; crate.visible = false;
  for (const r of [P.A, P.B]) { r.goal = null; r.crate = 0; r.stepTime = r.stepAt = 0; r.yaw = angDiff(r.yaw); if (P.state === 'on') r.play(null, now ? .01 : .7); r.freeFeet = P.M.seat; if (P.M.seat && P.state === 'on') { r.pos.z += .42 * cos(G.place.seat.yaw); r.pos.x += .42 * sin(G.place.seat.yaw); } }
  drawSides();
}

// ---------------------------------------------------------------- walking
function hits(c, p, r) { if (c.c) return Math.hypot(p.x - c.x, p.z - c.z) < c.r + r; return p.x > c.x0 - r && p.x < c.x1 + r && p.z > c.z0 - r && p.z < c.z1 + r; }
function collide(p, R = .24) {
  const [x0, x1, z0, z1] = G.place.bounds; p.x = clamp(p.x, x0, x1); p.z = clamp(p.z, z0, z1);
  for (const c of G.place.kit.colliders) {
    if (c.c) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz) || 1, m = c.r + R; if (d < m) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; } }
    else { const qx = clamp(p.x, c.x0, c.x1), qz = clamp(p.z, c.z0, c.z1), dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz); if (d > 0 && d < R) { p.x = qx + dx / d * R; p.z = qz + dz / d * R; } else if (d === 0) { const e = [p.x - c.x0, c.x1 - p.x, p.z - c.z0, c.z1 - p.z], i = e.indexOf(Math.min(...e)); if (i === 0) p.x = c.x0 - R; if (i === 1) p.x = c.x1 + R; if (i === 2) p.z = c.z0 - R; if (i === 3) p.z = c.z1 + R; } }
  }
}
function stick(i) { const n = input[i]; let x = n.x + n.r - n.l, y = n.y + n.d - n.u; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } return [x, y]; }
const damp = (a, b, k, dt) => lerp(b, a, Math.exp(-k * dt)), turn = (r, yaw, k, dt) => r.yaw += angDiff(yaw - r.yaw) * (1 - Math.exp(-k * dt));
function wish(i, dt) {
  if (G.mini?.drive) { const d = G.mini.drive(i, dt); if (d) return d; }
  if (G.mini && !G.mini.walk) return [0, 0]; if (G.bots[i]) return botWish(i, dt); if (menus[i].open) return [0, 0];
  const [x, y] = stick(i), c = cos(view.yaw), s = sin(view.yaw); return [x * c + y * s, -x * s + y * c];
}
function walk(i, dt) {
  const r = G.people[i], g = r.goal;
  if (g) {
    const tx = g.x + (g.out && !g.near ? g.out * sin(g.yaw) : 0), tz = g.z + (g.out && !g.near ? g.out * cos(g.yaw) : 0), dx = tx - r.pos.x, dz = tz - r.pos.z, d = Math.hypot(dx, dz);
    if (g.out && !g.near && d < .2) g.near = 1;
    if (d > .28 && !g.near) { r.speed = damp(r.speed, Math.min(1.35, d * 1.6 + .35), 8, dt); turn(r, Math.atan2(dx, dz), 9, dt); r.pos.x += sin(r.yaw) * r.speed * dt; r.pos.z += cos(r.yaw) * r.speed * dt; const o = G.people[1 - i], q = V(r.pos.x - o.pos.x, 0, r.pos.z - o.pos.z), l = q.length(); if (l < .36 && l > 0) r.pos.addScaledVector(q, (.36 - l) / l); if (!g.out) collide(r.pos, .2); }
    else { r.speed = damp(r.speed, 0, 12, dt); r.pos.x = damp(r.pos.x, tx, 6, dt); r.pos.z = damp(r.pos.z, tz, 6, dt); turn(r, g.yaw, 8, dt); g.done = d < .035 && Math.abs(angDiff(g.yaw - r.yaw)) < .1 && (!g.out || g.near); }
    return;
  }
  if (G.pair) return;
  const [x, z] = wish(i, dt), m = Math.min(1, Math.hypot(x, z)), top = G.mini?.speed || 1.55; r.speed = damp(r.speed, m > .08 ? m * top : 0, 9, dt); if (r.speed < .02) r.speed = 0;
  if (m > .08) { turn(r, Math.atan2(x, z), 9, dt); if (r.motion && !G.mini) r.play(null, .3); }
  r.pos.x += sin(r.yaw) * r.speed * dt; r.pos.z += cos(r.yaw) * r.speed * dt;
}
function walkTogether(dt) {
  const a = wish(0, dt), b = wish(1, dt), x = a[0] + b[0], z = a[1] + b[1], m = Math.min(1, Math.hypot(x, z)), [p, q] = G.people, sp = damp(p.speed, m > .08 ? m * 1.3 : 0, 7, dt);
  if (m > .08) G.heading += angDiff(Math.atan2(x, z) - G.heading) * (1 - Math.exp(-4 * dt)); G.center.x += sin(G.heading) * sp * dt; G.center.z += cos(G.heading) * sp * dt; collide(G.center, .5);
  const w = .27; for (const i of [0, 1]) { const r = G.people[i], s = i === G.leftOne ? -1 : 1, tx = G.center.x + s * w * cos(G.heading), tz = G.center.z - s * w * sin(G.heading), far = Math.hypot(tx - r.pos.x, tz - r.pos.z) > .5; r.speed = far ? Math.max(sp, 1) : sp < .02 ? 0 : sp; r.pos.x = damp(r.pos.x, tx, far ? 3 : 11, dt); r.pos.z = damp(r.pos.z, tz, far ? 3 : 11, dt); turn(r, G.heading, 9, dt); }
  q.phase = (p.phase + .5) % 1;
}

// ---------------------------------------------------------------- computer partner
const bot = { t: 3, to: null };
function botWish(i, dt) {
  const r = G.people[i], o = G.people[1 - i], d = V(o.pos.x - r.pos.x, 0, o.pos.z - r.pos.z), l = d.length(), near = 1.35 - G.love * .004;
  if (G.hold) return [0, 0]; if (l > near + .9) bot.go = 1; if (l < near) bot.go = 0; if (!bot.go) return [0, 0]; const k = clamp((l - near + .4) * .8, .4, 1); return [d.x / l * k, d.z / l * k];
}
function botThink(dt) {
  if (!solo() || G.mode !== 'date' || G.mini) return; const i = 1 - human1();
  if (G.ask?.to === i) { G.ask.t += dt; if (G.ask.t > G.ask.wait) { const hard = { kiss: 30, cuddle: 18, backhug: 15, face: 12, cheek: 10 }[G.ask.kind] || 0; answer(random() < clamp(.75 + (G.love - hard) / 60, .25, .98)); } return; }
  if (G.ask) { G.ask.t += dt; if (G.ask.t > 12) { G.ask = null; drawSides(); } return; }
  if (G.pair) { bot.t = 8 + random() * 8; return; }
  bot.t -= dt; if (bot.t < 0) { bot.t = 14 + random() * 12; const e = random(); if (e < .3) choose(i, 'compliment'); else if (e < .55) choose(i, 'roast'); else if (e < .65) choose(i, 'wave'); else choose(i, pick(['five', 'hug', 'hold', 'dance', ...(G.love > 25 ? ['cheek', 'cuddle', 'backhug'] : []), ...(G.love > 40 ? ['kiss', 'face'] : [])].filter(k => k !== 'hold' || !G.hold))); }
}

// ---------------------------------------------------------------- mini-games
const api = { G, input, name, say, note, burst, love, audio, scene, stick, view, press: (i, k) => press(i, k), end: () => endMini(), SOLO, bots: G.bots };
function startMini() {
  if (G.mini) { endMini(); return; } stopPair(true); setHold(false); G.ask = null; menus.forEach(m => m.open = false); idle(0); idle(1); audio.start();
  G.mini = MINI[G.place.game].start(api, $('mini')); $('mini').hidden = false; $('play').textContent = 'Quit game'; drawSides();
}
function endMini() { const m = G.mini; if (!m) return; G.mini = null; m.stop?.(); $('mini').replaceChildren(); $('mini').hidden = true; idle(0); idle(1); audio.play(G.placeId); drawTop(); drawSides(); }

// ---------------------------------------------------------------- camera
function camera(dt) {
  const [a, b] = G.people, k = x => 1 - Math.exp(-dt * x); view.user = Math.max(0, view.user - dt); let t = V(), dist, yaw = view.yaw, pitch = view.pitch, fx = 0, fy = 0;
  const tall = cam.aspect < .8;
  if (G.mode === 'create') {
    const r = G.people[G.who], face = G.tab === 'Face' || G.tab === 'Hair', H = r.d.headTop; t.set(r.pos.x, face ? r.d.mouthY + .06 : H * .52, r.pos.z); dist = face ? 1.02 : H * (tall ? 1.75 : 1.85); pitch = face ? .02 : .05; yaw = G.spin;
    if (innerWidth > 760 || innerHeight < 480) fx = Math.min(400, innerWidth) / innerWidth; else fy = .54;
    if (fy) dist = face ? 1.25 : H * 2.75;
  } else {
    t.copy(a.pos).add(b.pos).multiplyScalar(.5); const gap = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z), H = Math.max(a.d.headTop, b.d.headTop); t.y = .98; dist = Math.max(3.5, gap * (tall ? 2.3 : 1.25) + 2.5);
    const P = G.pair; if (P?.state === 'on') {
      const close = { kiss: 2.15, cheek: 2.2, face: 2.3, hug: 2.9, backhug: 2.8, cuddle: 2.9, dance: 3.7, five: 3 }[P.kind]; dist = close; t.y = { kiss: 1.38, cheek: 1.38, face: 1.32, cuddle: .8, dance: 1.0 }[P.kind] || 1.12; t.y *= H / 1.8;
      if (!view.user && P.kind !== 'dance') { const base = P.M.seat ? G.place.seat.yaw : P.M.behind ? P.yaw + .5 : null; let want = base; if (base == null) { const c1 = P.yaw + PI / 2 - .25, c2 = P.yaw - PI / 2 + .25; want = Math.abs(angDiff(c1 - view.yaw)) < Math.abs(angDiff(c2 - view.yaw)) ? c1 : c2; } view.yaw += angDiff(want + .12 * sin(G.t * .3) - view.yaw) * k(1.6); view.pitch = lerp(view.pitch, .1, k(1.6)); yaw = view.yaw; pitch = view.pitch; }
    }
    if (G.mode === 'title') { view.yaw += dt * .07; dist = tall ? 5 : 3.9; t.y = tall ? .55 : 1; fx = tall ? 0 : -.36; pitch = .09; }
    if (G.mini) { dist = Math.max(dist, G.mini.dist || 4.4); pitch = G.mini.pitch ?? pitch; t.y = G.mini.y ?? t.y; if (G.mini.yaw != null) { view.yaw += angDiff(G.mini.yaw - view.yaw) * k(3); yaw = view.yaw; } }
    dist = clamp(dist * view.zoom, 1.1, G.place.maxDist * 1.3);
  }
  view.dist = lerp(view.dist, dist, k(3)); view.tgt.lerp(t, k(G.mode === 'create' ? 7 : 4)); view.py = lerp(view.py ?? pitch, pitch, k(6));
  cam.position.set(view.tgt.x + sin(yaw) * cos(view.py) * view.dist, Math.max(.18, view.tgt.y + sin(view.py) * view.dist), view.tgt.z + cos(yaw) * cos(view.py) * view.dist);
  // walls vanish from outside (single-sided), but furniture in front of the lens is annoying: keep inside the room
  if (G.placeId === 'home' && G.mode !== 'create') cam.position.x = clamp(cam.position.x, -7, 7);
  cam.lookAt(view.tgt); view.fx = lerp(view.fx || 0, fx, k(6)); view.fy = lerp(view.fy || 0, fy, k(6));
  if (Math.abs(view.fx) + Math.abs(view.fy) > .002) cam.setViewOffset(innerWidth, innerHeight, view.fx * innerWidth / 2, view.fy * innerHeight / 2, innerWidth, innerHeight); else cam.clearViewOffset(); cam.updateProjectionMatrix();
}

// ---------------------------------------------------------------- loop
let last = 0, slow = 0, frames = 0;
function update(dt) {
  G.t += dt; const [a, b] = G.people, date = G.mode === 'date';
  if (date) { botThink(dt); stepPair(dt); if (G.hold && !G.pair) walkTogether(dt); else { walk(0, dt); walk(1, dt); if (!G.pair) { const d = V(a.pos.x - b.pos.x, 0, a.pos.z - b.pos.z), l = d.length(), m = .46; if (l < m && l > 0) { d.multiplyScalar((m - l) / l / 2); a.pos.add(d); b.pos.sub(d); } collide(a.pos); collide(b.pos); } } G.mini?.update?.(dt); }
  if (G.mode === 'title') { if (!G.pair) startPair('dance', 1); if (G.pair.t > 15.4 && G.pair.state === 'on') G.pair.t = 7.4; walk(0, dt); walk(1, dt); stepPair(dt); }
  const m0 = b.mouth(), m1 = a.mouth(); m0.y += .05; m1.y += .05; a.lookAt = m0; b.lookAt = m1;
  if (G.mode === 'create') { const c = cam.position.clone(); a.lookAt = b.lookAt = c; G.people.forEach((r, i) => { r.root.visible = i === G.who; r.speed = 0; }); } else a.root.visible = b.root.visible = true;
  G.people.forEach((r, i) => { r.mood = G.mode === 'create' ? .5 : .26 + .4 * G.love / 100; if (r.motion && !G.pair && !G.hold && r.mt > r.motion.time) r.play(null, .4); if (!G.pair && !r.motion && r.speed < .1 && !r.goal && date && !G.mini) { const o = G.people[1 - i], d = Math.atan2(o.pos.x - r.pos.x, o.pos.z - r.pos.z); if (Math.hypot(o.pos.x - r.pos.x, o.pos.z - r.pos.z) < 2.6 && Math.abs(angDiff(d - r.yaw)) > .75) r.turning = 1; if (r.turning) { turn(r, d, 3.5, dt); if (Math.abs(angDiff(d - r.yaw)) < .12) r.turning = 0; } } else r.turning = 0; });
  a.stepBody(dt); b.stepBody(dt); a.stepHands(); b.stepHands();
  G.place.kit.ticks.forEach(f => f(G.t, dt)); camera(dt); floats(dt);
}
function frame(now) {
  requestAnimationFrame(frame); if (G.manual) return; const real = (now - last) / 1000; last = now; const dt = Math.min(.05, real || .016); update(dt); renderer.render(scene, cam);
  // drop resolution if the device can't keep up
  if (real < .5) { frames++; slow += real; if (frames === 50) { if (slow / 50 > .03 && dpr > .75) { dpr = Math.max(.75, dpr * .82); resize(); } frames = slow = 0; } }
}

// ---------------------------------------------------------------- screens
function mode(m) {
  G.mode = m; $('title').hidden = m !== 'title'; $('creator').hidden = m !== 'create'; $('hud').hidden = m !== 'date';
  if (m !== 'title') stopPair(true); if (m === 'create') { if (G.mini) endMini(); setHold(false); G.ask = null; bubs.forEach((b, i) => { b?.e.remove(); bubs[i] = null; }); G.people.forEach((r, i) => { r.pos.set(0, 0, G.placeId === 'home' ? .9 : .4); r.yaw = 0; r.freeFeet = true; r.play(null, .01); }); view.yaw = 0; }
  if (m === 'date') { G.people.forEach((r, i) => { r.root.visible = true; r.pos.set(G.place.spawn[i][0], 0, G.place.spawn[i][1]); r.yaw = i ? -.9 : .9; r.freeFeet = true; }); view.yaw = 0; view.pitch = .13; view.zoom = 1; view.user = 0; bot.t = 6; drawTop(); drawSides(); }
}
function drawModes() {
  const M = [[[false, false], 'Two players', touch ? 'One phone, each side has its own stick' : 'One keyboard: WASD + E, and arrows + Enter'], [[true, false], `Play as ${name(1)}`, `The computer plays ${name(0)}`], [[false, true], `Play as ${name(0)}`, `The computer plays ${name(1)}`]];
  $('modes').replaceChildren(...M.map(([b, t, s]) => { const e = el('button', '', t); e.append(el('small', '', s)); e.setAttribute('aria-pressed', b[0] === G.bots[0] && b[1] === G.bots[1]); e.onclick = () => { G.bots.splice(0, 2, ...b); store.set('bots', b); drawModes(); }; return e; }));
}
G.spin = .25; let spinDrag;
$('view').addEventListener('pointermove', e => { if (G.mode === 'create' && e.buttons) G.spin -= e.movementX * .01; });
const pending = [0, 0];
function changed(i, live) {
  store.set('couple', G.cfgs); const h = G.people[i].h; if (live) { const dark = G.cfgs[i].tone > .62; if (h.dark === dark) { h.colors(); return; } }
  if (pending[i]) { pending[i] = 2; return; } pending[i] = 1;
  setTimeout(async () => { try { h.dark = G.cfgs[i].tone > .62; await h.set(G.cfgs[i]); G.people[i].style = G.cfgs[i].sex === 'female' ? 1 : 0; G.people[i].freeFeet = true; } catch (e) { note(e.message); } const again = pending[i] === 2; pending[i] = 0; if (again) changed(i); }, 30);
}

async function boot() {
  const bar = p => $('bar').style.width = p + '%';
  try {
    Human.manifest = await loadManifest(); bar(15); await preload(); bar(55);
    for (const [i, c] of G.cfgs.entries()) { const h = new Human(c); h.dark = c.tone > .62; await h.set(c); const r = new Rig(h); G.people.push(r); scene.add(h.root); bar(72 + i * 14); }
    for (const r of G.people) { r.root.updateMatrixWorld(true); }
    setPlace(PLACES[store.get('place')] ? store.get('place') : 'rooftop');
  } catch (e) { $('loadmsg').textContent = location.protocol === 'file:' ? 'Open this through a local server: run  python3 -m http.server  in this folder.' : 'Loading failed: ' + e.message; console.error(e); return; }
  const ui = creator({ cfgs: G.cfgs, onChange: changed, onWho: i => { G.who = i; }, onTab: t => { G.tab = t; }, onDone: () => { audio.start(); mode('date'); } });
  const create = () => { audio.start(); mode('create'); ui.open(solo() ? human1() : 0); };
  $('tocreate').onclick = create; $('edit').onclick = create; $('quick').onclick = () => { audio.start(); mode('date'); }; $('mute').onclick = () => { audio.start(); $('mute').textContent = audio.toggle() ? 'Sound on' : 'Sound off'; }; $('play').onclick = () => startMini();
  drawModes(); mode('title'); bar(100); $('load').style.opacity = 0; setTimeout(() => $('load').remove(), 650); requestAnimationFrame(t => { last = t; frame(t); });
  window.game = Object.assign(api, { mode, setPlace, startPair, choose, answer, startMini, endMini, update, draw: () => renderer.render(scene, cam), info: renderer.info, ready: true });
}
boot();
