// Character creator panel, built from a list of fields.
import { DEFAULTS, SKIN_TONES, Human } from './human.js';
export const $ = id => document.getElementById(id);
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const DYE = [null, '#c8323c', '#e8765a', '#efb64a', '#3f8a5a', '#2f7f86', '#3b5aa0', '#7a4a8c', '#e9a3b4', '#f2ece2', '#2a2628'];
const HAIRC = ['#16100e', '#2a1a12', '#4a2a1b', '#7a4526', '#a8693a', '#c9995a', '#e3c88f', '#a63a1e', '#8d8782', '#d9d4cc', '#c2527a', '#3d6a9a'];
const LIPS = ['#b5354a', '#d4574f', '#8c1f33', '#c9706c', '#e0486e', '#7a3a34'];
const pct = v => Math.round(v * 100) + '%', sg = v => (v > 0 ? '+' : '') + Math.round(v * 100);
const D = (k, label) => ({ t: 'range', label, min: -1, max: 1, get: c => c.detail[k] || 0, set: (c, v) => c.detail[k] = v, fmt: sg });
const R = (k, label, min, max, fmt = pct, live) => ({ t: 'range', label, min, max, get: c => c[k], set: (c, v) => c[k] = v, fmt, live });
const H = (i, label) => ({ t: 'range', label, min: 0, max: 1, get: c => c.heritage[i], set: (c, v) => c.heritage[i] = v, fmt: pct });

const TABS = {
  Face: [
    { t: 'opts', label: 'Face shape', k: 'headShape', list: () => ['oval', 'round', 'square', 'rectangular', 'triangular', 'invertedtriangular', 'diamond'].map((id, i) => ({ id, label: ['Oval', 'Round', 'Square', 'Long', 'Triangle', 'Heart', 'Diamond'][i] })) },
    R('headAmount', 'Shape strength', 0, 1), H(0, 'European features'), H(1, 'African features'), H(2, 'Asian features'),
    D('jaw', 'Jaw width'), D('chin', 'Chin length'), D('cheekbones', 'Cheekbones'), D('cheeks', 'Cheek fullness'), D('eyeSize', 'Eye size'), D('eyeTilt', 'Eye tilt'), D('eyeSpacing', 'Eye spacing'), D('browAngle', 'Brow angle'),
    D('noseWidth', 'Nose width'), D('noseLength', 'Nose length'), D('noseBridge', 'Nose bridge'), D('noseTip', 'Nose tip'), D('mouthWidth', 'Mouth width'), D('upperLip', 'Upper lip'), D('lowerLip', 'Lower lip'), D('ears', 'Ear size'),
    { t: 'opts', label: 'Eye colour', k: 'eyes', list: () => Human.manifest.eyes.map(id => ({ id, label: { bluegreen: 'Sea green', brownlight: 'Hazel', deepblue: 'Deep blue', lightblue: 'Light blue' }[id] || id[0].toUpperCase() + id.slice(1) })) },
  ],
  Body: [
    { t: 'text', label: 'Name' }, { t: 'opts', label: 'Body type', k: 'sex', list: () => [{ id: 'female', label: 'Feminine' }, { id: 'male', label: 'Masculine' }] },
    { t: 'range', label: 'Height', min: 145, max: 205, step: 1, get: c => c.height, set: (c, v) => c.height = v, fmt: v => `${v} cm, ${Math.floor(Math.round(v / 2.54) / 12)}'${Math.round(v / 2.54) % 12}"` },
    { ...R('weight', 'Weight', -1, 1, (v, c) => Math.round((21.6 + v * (v > 0 ? 11 : 4.6) + Math.max(0, c.muscle) * 2.5) * (c.height / 100) ** 2) + ' kg') },
    R('muscle', 'Muscle', -1, 1, sg), D('shoulders', 'Shoulders'), D('waist', 'Waist'), { t: 'range', label: 'Age', min: 21, max: 70, step: 1, get: c => c.age, set: (c, v) => c.age = v, fmt: v => v },
    { ...R('tone', 'Skin tone', 0, 1, () => '', true), trk: `linear-gradient(90deg,${SKIN_TONES})` }, R('tan', 'Tan', 0, 1, pct, true),
  ],
  Hair: [
    { t: 'opts', label: 'Hairstyle', k: 'hair', list: () => [...Human.manifest.hair, { id: 'none', label: 'Shaved' }] }, { t: 'sw', label: 'Hair colour', k: 'hairColor', list: HAIRC, live: true },
    R('stubble', 'Beard shadow', 0, 1, pct, true), R('lips', 'Lipstick', 0, 1, pct, true), { t: 'sw', label: 'Lip colour', k: 'lipColor', list: LIPS, live: true },
  ],
  Clothes: [
    { t: 'opts', label: 'Outfit', k: 'outfit', list: c => Human.manifest.outfits[c.sex] }, { t: 'sw', label: 'Colour', k: 'outfitColor', list: DYE, live: true },
    { t: 'opts', label: 'Shoes', k: 'shoes', list: () => [{ id: 'none', label: 'Barefoot' }, ...Human.manifest.shoes] }, { t: 'opts', label: 'Extras', k: 'glasses', list: () => [{ id: false, label: 'None' }, { id: true, label: 'Shades' }] },
  ],
};

export function creator({ cfgs, onChange, onWho, onTab, onDone }) {
  let who = 0, tab = 'Body';
  const clone = o => JSON.parse(JSON.stringify(o));
  const pressed = (b, v) => b.setAttribute('aria-pressed', !!v);
  function draw() {
    const c = cfgs[who];
    $('who').replaceChildren(...cfgs.map((q, i) => { const b = el('button', '', q.name || 'Player ' + (i + 1)); pressed(b, i === who); b.onclick = () => { who = i; onWho(i); draw(); }; return b; }));
    $('tabs').replaceChildren(...Object.keys(TABS).map(t => { const b = el('button', '', t); pressed(b, t === tab); b.onclick = () => { tab = t; onTab(t); draw(); $('fields').scrollTop = 0; }; return b; }));
    $('fields').replaceChildren(...TABS[tab].map((f, n) => {
      const w = el('div', 'f'), h = el('span', '', f.label), out = el('em'); h.append(out); w.append(h);
      if (f.t === 'range') {
        const i = el('input'); i.type = 'range'; i.id = `f-${tab}-${n}`; i.setAttribute('aria-label', f.label); i.min = f.min; i.max = f.max; i.step = f.step || .01; i.value = f.get(c); if (f.trk) i.style.setProperty('--trk', f.trk);
        const show = () => out.textContent = f.fmt(+i.value, c); show();
        i.oninput = () => { f.set(c, +i.value); show(); onChange(who, f.live); }; i.onchange = () => tab === 'Body' && f.label !== 'Weight' && draw(); w.append(i);
      } else if (f.t === 'text') { const i = el('input'); i.type = 'text'; i.id = 'f-name'; i.maxLength = 14; i.value = c.name; i.setAttribute('aria-label', 'Name'); i.oninput = () => { c.name = i.value.trim() || 'Player ' + (who + 1); $('who').children[who].textContent = c.name; onChange(who, true); }; w.append(i); }
      else if (f.t === 'opts') { const g = el('div', 'opts'); for (const o of f.list(c)) { const b = el('button', '', o.label); pressed(b, c[f.k] === o.id); b.onclick = () => {
        if (f.k === 'sex' && c.sex !== o.id) { const d = clone(DEFAULTS[o.id]); c.outfit = d.outfit; c.outfitColor = null; c.shoes = d.shoes; c.stubble = d.stubble; c.lips = d.lips; c.hair = d.hair; c.detail = d.detail; c.headShape = d.headShape; c.height = d.height; }
        c[f.k] = o.id; if (f.k === 'outfit') c.outfitColor = null; onChange(who); draw(); }; g.append(b); } w.append(g); }
      else { const g = el('div', 'sw'); for (const v of f.list) { const b = el('button', '', v ? '' : 'As is'); if (v) b.style.backgroundColor = v; b.setAttribute('aria-label', v ? 'Colour ' + v : 'Original colour'); pressed(b, c[f.k] === v); b.onclick = () => { c[f.k] = v; onChange(who, true); [...g.children].forEach(q => pressed(q, q === b)); }; g.append(b); } w.append(g); }
      return w;
    }));
  }
  const pick = a => a[Math.random() * a.length | 0], r = (a, b) => a + Math.random() * (b - a), M = () => Human.manifest;
  $('rand').onclick = () => {
    const c = cfgs[who], f = c.sex === 'female', tone = Math.random();
    Object.assign(c, { height: Math.round(f ? r(152, 180) : r(166, 198)), weight: r(-.5, .55), muscle: r(-.2, .6), age: Math.round(r(22, 45)), tone, tan: r(0, .5), heritage: tone > .62 ? [r(0, .3), 1, r(0, .2)] : [r(.2, 1), r(0, .3), r(0, 1)],
      headShape: pick(['oval', 'round', 'square', 'rectangular', 'invertedtriangular', 'diamond']), headAmount: r(.1, .5), hair: pick(f ? ['long', 'ponytail', 'bob', 'straightbob', 'braid', 'afro'] : ['short1', 'short2', 'short3', 'short4', 'afro']), hairColor: pick(tone > .5 ? HAIRC.slice(0, 4) : HAIRC.slice(0, 8)), eyes: pick(M().eyes), stubble: f ? 0 : r(0, .8), lips: f ? r(.2, .9) : 0, lipColor: pick(LIPS), outfit: pick(M().outfits[c.sex]).id, outfitColor: Math.random() < .6 ? null : pick(DYE), shoes: pick(M().shoes).id, glasses: Math.random() < .12 });
    c.detail = {}; for (const k of ['jaw', 'chin', 'cheekbones', 'cheeks', 'eyeSize', 'eyeTilt', 'noseWidth', 'noseLength', 'noseTip', 'mouthWidth', 'upperLip', 'lowerLip', 'shoulders', 'waist']) c.detail[k] = r(-.4, .4);
    onChange(who); draw();
  };
  $('reset').onclick = () => { const n = cfgs[who].name; Object.assign(cfgs[who], clone(DEFAULTS[cfgs[who].sex]), { name: n }); onChange(who); draw(); };
  $('done').onclick = onDone;
  return { open(i = 0) { who = i; draw(); onWho(i); onTab(tab); } };
}
