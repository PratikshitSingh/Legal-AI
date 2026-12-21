import * as THREE from '../vendor/three.module.min.js';
import { el } from './ui.js';
const { sin, cos, PI, random } = Math, shuffle = a => a.map(v => [random(), v]).sort((x, y) => x[0] - y[0]).map(v => v[1]);

function finish(A, box, title, text, gain) {
  A.love(gain, 'mini'); A.audio.fx('win'); A.burst(14); const e = el('div', 'end'), b = el('button', 'big', 'Back to the date'); e.append(el('h2', '', title), el('p', '', text), b); b.onclick = A.end; box.replaceChildren(e); b.focus({ preventScroll: true });
}
const winner = (A, s) => s[0] === s[1] ? "It's a tie" : `${A.name(s[0] > s[1] ? 0 : 1)} wins`;

// ---------------------------------------------------------------- Same Brain: pick in secret, score when you match
const QS = [['Perfect Sunday', 'Sleep till noon', 'Early hike'], ['Movie night', 'Horror', 'Rom-com'], ['Pizza topping', 'Pineapple', 'Hell no'], ['Road trip job', 'Driver', 'DJ'], ['Who said "I love you" first', 'Left player', 'Right player'], ['Zombie plan', 'Fight', 'Hide'], ['Dream trip', 'Tokyo', 'Rome'], ['Pet', 'Dog', 'Cat'], ['Who steals the blanket', 'Left player', 'Right player'], ['Fancy dinner or street food', 'Fancy', 'Street'], ['Argument style', 'Talk now', 'Cool off first'], ['Who apologises first', 'Left player', 'Right player'], ['Late-night snack', 'Sweet', 'Salty'], ['Text or call', 'Text', 'Call'], ['Who is the better driver', 'Left player', 'Right player'], ['Big wedding', 'Huge party', 'Just us two']];
const meld = { name: 'Play Same Brain', start(A, box) {
  const qs = shuffle(QS).slice(0, 6); let n = 0, pick = [null, null], score = 0, wait = 0, botT = 1.5, shown = false, over = false; const fix = s => s === 'Left player' ? A.name(0) : s === 'Right player' ? A.name(1) : s;
  const draw = () => {
    const q = qs[n], w = el('div', 'quiz'), c = el('div', 'cols'); w.append(el('h2', '', q[0]), c);
    [0, 1].forEach(i => { const d = el('div', 'c' + i), bot = A.G.bots[i]; d.append(el('h3', '', shown ? A.name(i) : pick[i] != null ? `${A.name(i)}: locked in` : bot ? `${A.name(i)} is thinking` : `${A.name(i)}: pick in secret`)); [1, 2].forEach(k => { const b = el('button', shown && pick[i] === k - 1 ? 'on' : '', fix(q[k])); b.disabled = bot || pick[i] != null; b.onclick = () => choose(i, k - 1); d.append(b); }); c.append(d); });
    w.append(el('p', '', shown ? (pick[0] === pick[1] ? 'Same brain!' : 'Nope. Discuss.') : `Question ${n + 1} of ${qs.length}. Matches so far: ${score}`)); box.replaceChildren(w);
  };
  const choose = (i, k) => { if (pick[i] != null || shown || over) return; pick[i] = k; A.audio.fx('tap'); if (pick[0] != null && pick[1] != null) { shown = true; wait = 2.1; const ok = pick[0] === pick[1]; if (ok) { score++; A.audio.fx('yes'); A.burst(5); } else A.audio.fx('no'); A.G.people.forEach(r => r.play(ok ? A.SOLO.cheer : A.SOLO.shake, .3)); } draw(); };
  draw();
  return { dist: 3.6, y: .62, press: (i, k) => { if (!A.G.bots[i] && (k === 0 || k === 3)) choose(i, k ? 1 : 0); },
    update(dt) { if (over) return; if (shown) { wait -= dt; if (wait < 0) { n++; if (n === qs.length) { over = true; finish(A, box, `${score} out of ${qs.length}`, ['Have you two met?', 'Opposites attract, allegedly.', 'Opposites attract, allegedly.', 'Solid. Room for debate.', 'Pretty damn in sync.', 'Creepy good.', 'One brain, two bodies.'][score], 2 + score * 1.5); return; } pick = [null, null]; shown = false; botT = .8 + random() * 1.6; draw(); } }
      else { botT -= dt; if (botT < 0) A.G.bots.forEach((b, i) => { if (b && pick[i] == null) choose(i, random() < .5 ? 0 : 1); }); } } };
} };

// ---------------------------------------------------------------- Shell Rush: grab more than your date
const shells = { name: 'Play Shell Rush', start(A, box) {
  const sh = new THREE.Shape(); sh.moveTo(0, 0); for (let i = 0; i <= 24; i++) { const a = lerpA(i / 24); sh.lineTo(sin(a) * (1 + .06 * cos(i * 3.14)), cos(a) * (1 + .06 * cos(i * 3.14))); } const g = new THREE.ExtrudeGeometry(sh, { depth: .25, bevelSize: .06, bevelThickness: .12, bevelSegments: 3, steps: 1 }); g.scale(.13, .13, .13); g.translate(0, -.06, 0);
  function lerpA(t) { return -1.25 + 2.5 * t; }
  const mats = [['#ffe9df', 1], ['#ff9d86', 1], ['#ffd25e', 3]].map(([c, v]) => [new THREE.MeshStandardMaterial({ color: c, roughness: .3, emissive: c, emissiveIntensity: v > 1 ? .5 : .15 }), v]), list = [], s = [0, 0]; let t = 40, over = false;
  const [x0, x1, z0, z1] = A.G.place.bounds, cols = A.G.place.kit.colliders, free = (x, z) => !cols.some(c => c.c ? Math.hypot(x - c.x, z - c.z) < c.r + .4 : x > c.x0 - .4 && x < c.x1 + .4 && z > c.z0 - .4 && z < c.z1 + .4);
  const spot = o => { let x, z, k = 0; do { x = x0 + .3 + random() * (x1 - x0 - .6); z = z0 + .5 + random() * (z1 - z0 - .8); } while (!free(x, z) && k++ < 50); const m = random() < .15 ? mats[2] : mats[random() * 2 | 0]; o.v = m[1]; o.m.material = m[0]; o.m.position.set(x, .2, z); o.m.scale.setScalar(m[1] > 1 ? 1.35 : 1); o.t = random() * 6; };
  for (let i = 0; i < 9; i++) { const o = { m: new THREE.Mesh(g, mats[0][0]) }; o.m.castShadow = true; A.scene.add(o.m); spot(o); list.push(o); }
  const w = el('div', 'score'), a = el('b'), c = el('span'), b = el('b'); w.append(a, c, b); box.replaceChildren(w); A.note('Run! Gold shells are worth 3', 2.5);
  const G = { walk: true, speed: 3, dist: 6.4, pitch: .5, y: .5, yaw: 0,
    drive(i) { if (over) return [0, 0]; if (!A.G.bots[i]) return null; const p = A.G.people[i].pos; let best, bd = 1e9; for (const o of list) { const d = Math.hypot(o.m.position.x - p.x, o.m.position.z - p.z) / o.v; if (d < bd) { bd = d; best = o; } } const dx = best.m.position.x - p.x, dz = best.m.position.z - p.z, l = Math.hypot(dx, dz) || 1; return [dx / l * .55, dz / l * .55]; },
    update(dt) { if (over) return; t -= dt; a.textContent = s[0]; b.textContent = s[1]; c.textContent = Math.ceil(t) + 's'; for (const o of list) { o.t += dt; o.m.rotation.y = o.t * 2; o.m.position.y = .2 + .05 * sin(o.t * 3); A.G.people.forEach((r, i) => { if (Math.hypot(o.m.position.x - r.pos.x, o.m.position.z - r.pos.z) < .42) { s[i] += o.v; A.audio.fx('pick'); spot(o); } }); }
      if (t <= 0) { over = true; G.walk = false; list.forEach(o => o.m.visible = false); const wi = s[0] === s[1] ? -1 : s[0] > s[1] ? 0 : 1; A.G.people.forEach((r, i) => r.play(wi < 0 || wi === i ? A.SOLO.cheer : A.SOLO.shake, .3)); finish(A, box, winner(A, s), `${A.name(0)} ${s[0]}, ${A.name(1)} ${s[1]}. Loser buys dinner.`, 6); } },
    stop() { list.forEach(o => A.scene.remove(o.m)); g.dispose(); mats.forEach(m => m[0].dispose()); } };
  return G;
} };

// ---------------------------------------------------------------- Dance Battle: hit the arrows on the beat
const dance = { name: 'Play Dance Battle', start(A, box) {
  const bpm = 112, beat = 60 / bpm, len = 32, lead = 2.2, notes = [], s = [0, 0], combo = [0, 0], done = [0, 0]; let t = -lead - .3, over = false, nb = 0;
  let k = 0, prev = -1; while (k < len) { let d; do d = random() * 4 | 0; while (d === prev && random() < .7); prev = d; notes.push([k, d]); k += k > 16 && random() < .35 ? .5 : k > 6 && random() < .55 ? 1 : random() < .5 ? 1 : 2; }
  const w = el('div', 'score'), a = el('b'), c = el('span', '', ''), b = el('b'); w.append(a, c, b); const L = el('div', 'lanes'), arrow = d => el('i', 'arrow a' + d), order = [0, 1, 2, 3];
  const P = [0, 1].map(i => { const q = el('div', 'lane4 c' + i), j = el('div', 'judge'), T = order.map(d => { const e = el('div', 't'); e.style.left = d * 25 + 2 + '%'; e.append(arrow(d)); q.append(e); return e; }); q.append(j); q.onpointerdown = e => { const r = q.getBoundingClientRect(); if (!A.G.bots[i]) hit(i, Math.min(3, (e.clientX - r.left) / r.width * 4 | 0)); }; L.append(q); return { q, j, T, n: notes.map(([k, d]) => ({ at: k * beat, d, e: null, s: 0, bot: random() < .82 ? (random() - .5) * .12 : 9 })) }; });
  box.replaceChildren(w, L); A.audio.play('battle'); A.G.people.forEach((r, i) => { r.goal = { x: i ? .85 : -.85, z: .7, yaw: i ? -.25 : .25 }; r.play(A.SOLO.groove, .5, { bpm }); });
  const judge = (i, x) => { P[i].j.textContent = x; P[i].jt = .5; };
  function hit(i, d) {
    if (over) return; const T = P[i].T[d]; T.classList.add('hit'); setTimeout(() => T.classList.remove('hit'), 110); const r = A.G.people[i]; if (r.motion === A.SOLO.groove) { r.data.move = d; r.data.at = r.mt; }
    let best; for (const n of P[i].n) if (!n.s && n.d === d && Math.abs(n.at - t) < .2 && (!best || Math.abs(n.at - t) < Math.abs(best.at - t))) best = n;
    if (!best) { combo[i] = 0; judge(i, ''); return; } const e = Math.abs(best.at - t); best.s = 1; best.e?.remove(); combo[i]++; const v = e < .075 ? 100 : 60; s[i] += v + Math.min(50, combo[i] * 5); judge(i, (e < .075 ? 'Perfect' : 'Good') + (combo[i] > 3 ? ` x${combo[i]}` : '')); A.audio.fx('hit');
  }
  return { dist: 4.3, y: .95, pitch: .1, yaw: 0, press: (i, k) => { if (!A.G.bots[i] && typeof k === 'number') hit(i, k); },
    update(dt) {
      if (over) return; t += dt; a.textContent = s[0]; b.textContent = s[1]; c.textContent = t < 0 ? 'Ready' : 'vs'; const bn = Math.floor(t / beat); if (bn !== nb) { nb = bn; A.G.place.pulse?.(bn + 99); }
      P.forEach((p, i) => { const H = p.q.clientHeight, sp = (H - 60) / lead; if (p.jt) { p.jt -= dt; if (p.jt <= 0) { p.jt = 0; p.j.textContent = ''; } } for (const n of p.n) { if (n.s) continue; const d = n.at - t; if (d < lead && !n.e) { n.e = el('div', 'n'); n.e.style.left = n.d * 25 + 2 + '%'; n.e.append(arrow(n.d)); p.q.append(n.e); } if (n.e) n.e.style.transform = `translateY(${-d * sp}px)`; if (A.G.bots[i] && d < n.bot && n.bot < 1) { n.bot = 9; hit(i, n.d); } else if (d < -.2) { n.s = 2; n.e?.remove(); combo[i] = 0; judge(i, 'Miss'); } } });
      if (t > len * beat + 1) { over = true; const wi = s[0] === s[1] ? -1 : s[0] > s[1] ? 0 : 1; A.G.people.forEach((r, i) => r.play(wi < 0 || wi === i ? A.SOLO.cheer : A.SOLO.laugh, .3)); finish(A, box, winner(A, s), `${A.name(0)} ${s[0]}, ${A.name(1)} ${s[1]}`, 7); }
    }, stop() { A.G.people.forEach(r => r.goal = null); } };
} };
export const MINI = { meld, shells, dance };
