// All sound is synthesised: a small chord loop per place plus effects.
let ac, master, music, bus, on = true, timer = 0, next = 0, step = 0, song = 'home';
const SONGS = {
  home: { bpm: 74, chords: [[53, 60, 64, 69], [50, 57, 60, 65], [55, 62, 65, 71], [48, 55, 64, 67]] },
  beach: { bpm: 84, chords: [[50, 57, 61, 66], [47, 54, 59, 62], [43, 55, 59, 62], [45, 57, 61, 64]] },
  rooftop: { bpm: 68, chords: [[49, 56, 60, 63], [46, 53, 61, 65], [51, 58, 61, 66], [44, 56, 60, 63]] },
  battle: { bpm: 112, beat: true, chords: [[45, 57, 60, 64], [41, 57, 60, 65], [48, 55, 60, 64], [43, 55, 59, 62]] },
};
const hz = n => 440 * 2 ** ((n - 69) / 12);
function tone(f, t, d, { type = 'sine', g = .1, to = music, slide, a = .008 } = {}) {
  const o = ac.createOscillator(), e = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
  e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(e).connect(to); o.start(t); o.stop(t + d + .02);
}
let nb; function hiss(t, d, g, f, q = 1, to = music) {
  if (!nb) { nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const x = nb.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1; }
  const s = ac.createBufferSource(), b = ac.createBiquadFilter(), e = ac.createGain(); s.buffer = nb; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(b).connect(e).connect(to); s.start(t, Math.random()); s.stop(t + d);
}
function pump() {
  if (!ac || ac.state !== 'running') return;
  if (next < ac.currentTime) next = ac.currentTime + .05;
  while (next < ac.currentTime + .25) {
    const S = SONGS[song], b = 60 / S.bpm / 2, c = S.chords[(step >> 3) % 4], i = step % 8;
    if (S.beat) { if (i % 2 === 0) tone(120, next, .2, { g: .5, slide: 42 }); if (i % 4 === 2) hiss(next, .14, .22, 1900, .7); hiss(next, .04, .07, 8500, 1); tone(hz(c[0] - 12), next, b * .8, { type: 'triangle', g: i % 3 === 0 ? .3 : .12 }); tone(hz(c[1 + i % 3] + 12), next, .16, { type: 'square', g: .03 }); }
    else { if (i === 0) c.forEach((n, j) => tone(hz(n), next + j * .02, b * 9, { g: .045, a: .5, type: 'triangle' })); if (i === 0) tone(hz(c[0] - 12), next, b * 6, { g: .13 }); if (Math.random() < .62) tone(hz(c[1 + (i * 2 + (step >> 4)) % 3] + (i % 3 ? 12 : 24)), next, .9, { g: .038 }); hiss(next, .05, i % 2 ? .012 : .005, 7000); }
    next += b; step++;
  }
}
export const audio = {
  start() { if (ac) { ac.resume?.(); return; } try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; } master = ac.createDynamicsCompressor(); master.connect(ac.destination); music = ac.createGain(); music.gain.value = .55; music.connect(master); bus = ac.createGain(); bus.connect(master); timer = setInterval(pump, 60); ac.resume?.(); },
  play(s) { song = s; step = 0; },
  toggle() { on = !on; if (ac) { music.gain.value = on ? .55 : 0; bus.gain.value = on ? 1 : 0; } return on; },
  fx(n) {
    if (!ac || ac.state !== 'running' || !on) return; const t = ac.currentTime, o = { to: bus };
    if (n === 'tap') tone(620, t, .07, { ...o, g: .06 });
    if (n === 'ask') [72, 76].forEach((m, i) => tone(hz(m), t + i * .09, .25, { ...o, g: .1 }));
    if (n === 'yes') [72, 76, 79, 84].forEach((m, i) => tone(hz(m), t + i * .06, .35, { ...o, g: .09 }));
    if (n === 'no') [64, 60].forEach((m, i) => tone(hz(m), t + i * .12, .25, { ...o, g: .09, type: 'triangle' }));
    if (n === 'kiss') { hiss(t, .06, .25, 2600, 3, bus); tone(900, t, .07, { ...o, g: .07, slide: 1900 }); }
    if (n === 'clap') hiss(t, .12, 1, 1500, .6, bus);
    if (n === 'pick') tone(880, t, .16, { ...o, g: .1, slide: 1500 });
    if (n === 'hit') tone(1040, t, .09, { ...o, g: .07, type: 'triangle' });
    if (n === 'miss') tone(150, t, .14, { ...o, g: .12, type: 'triangle' });
    if (n === 'win') [72, 76, 79, 84, 88].forEach((m, i) => tone(hz(m), t + i * .09, .5, { ...o, g: .1 }));
  },
};
