// What each action looks like. `body` places hips/spine/feet/face, `hands` runs
// after both bodies are posed, so hands can hold on to the partner as they move.
import * as THREE from '../vendor/three.module.min.js';
import { C, F, clamp, lerp, ease, bump } from './rig.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { sin, cos, PI } = Math;
const add = (a, b, k = 1) => a.clone().addScaledVector(b, k);
const UP = V(0, 1, 0);
const eyes = (p, v) => { p[F.blinkL] = Math.max(p[F.blinkL], v); p[F.blinkR] = Math.max(p[F.blinkR], v); };
const headQ = (yaw, pitch, roll) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));

/** Palm flat on a partner contact point. */
function touch(r, h, o, name, fingers, elbow, w = 1, slide = V()) {
  const a = o.anchor(name), p = a.p.addScaledVector(a.n, .012).add(slide);
  r.mix(h, w, p, elbow, fingers, a.n.negate());
}
const mouthH = r => r.d.mouthY + r.h.soleDrop + r.crate;
const tiptoe = (p, k) => { for (const o of [C.LF, C.RF]) { p[o + 3] += k * 5.2; p[o + 1] += k; } p[C.hy] += k; };
const lift = (p, r) => { p[C.lift] += r.crate; };

// ---------------------------------------------------------------- together
export const PAIR = {
  hug: {
    label: 'Hug', love: 5, time: 9, gap: (a, b) => (a.h.depth.front + b.h.depth.front) * .93, offset: .05,
    body(p, r, t, { o, tall, diff }) {
      const k = ease(t / .8), sw = sin(t * 1.1) * k; lift(p, r);
      p[C.bend] += k * (tall ? .1 + clamp(diff, 0, .4) * .9 : .03); p[C.lean] += k * -.10 + sw * .02; p[C.hx] += sw * .014;
      p[C.look] = 1 - k; p[C.tilt] += k * (tall ? -.24 : .1); p[C.turn] += k * (tall ? -.12 : .55); p[C.nod] += k * (tall ? .18 : -.06);
      eyes(p, .92 * ease((t - .5) / .7)); p[F.smile] += .5 * k; p[C.curlL] = p[C.curlR] = lerp(.28, .1, k);
      if (!tall && diff > .1) tiptoe(p, k * Math.min(.035, diff * .15));
    },
    hands(H, r, t, { o, tall }) {
      const k = ease((t - .1) / .75), s = r.side(), f = r.fwd(), rub = V(0, sin(t * 1.9) * .025 * k, 0);
      const [L, R] = tall ? ['backUpR', 'backUpL'] : ['backLowR', 'backLowL'];
      const up = tall ? -.15 : .35;
      touch(r, H[0], o, L, add(add(s, UP, -up), f, 0).negate(), add(add(s, UP, tall ? .25 : -.7), f, -.1), k, rub);
      touch(r, H[1], o, R, add(add(s, UP, up), f, 0), add(add(s, UP, tall ? -.25 : .7), f, .1).negate(), k, rub.clone().negate());
    },
  },
  backhug: {
    label: 'Hug from behind', love: 5, time: 8, behind: true, gap: (a, b) => (a.h.depth.front + b.h.depth.back) + .015, offset: 0,
    body(p, r, t, { o, lead, diff, tall }) {
      const k = ease(t / .9), sw = sin(t * 1.0) * k; lift(p, r);
      p[C.hx] += (lead ? 1 : 1) * sw * .02; p[C.lean] -= sw * .03; p[C.look] = 1 - k; p[F.smile] += .6 * k; p[C.curlL] = p[C.curlR] = .15;
      if (lead) { p[C.bend] += k * (.1 + (tall ? diff * .7 : 0)); p[C.tilt] += k * -.28; p[C.lean] -= k * .07; p[C.nod] += k * .12; eyes(p, .9 * ease((t - .8) / .8)); }
      else { p[C.bend] -= k * .05; p[C.tilt] += k * -.2; p[C.turn] += k * .12; p[C.nod] -= k * .08; eyes(p, .55 * ease((t - 1) / .8)); }
    },
    hands(H, r, t, { o, lead }) {
      const s = r.side(), f = r.fwd();
      if (lead) {
        const k = ease((t - .15) / .8);
        touch(r, H[0], o, 'belly', add(s.clone().negate(), UP, .12), add(add(s, UP, -.8), f, -.1), k, s.clone().multiplyScalar(.03).addScaledVector(UP, .025));
        touch(r, H[1], o, 'belly', add(s.clone(), UP, .12), add(add(s.clone().negate(), UP, -.8), f, -.1), k, s.clone().multiplyScalar(-.03).addScaledVector(UP, -.035));
      } else {
        const k = ease((t - .8) / .8);
        for (const [i, n, q] of [[0, 'Left', 1], [1, 'Right', -1]]) {
          const a = o.bonePos(n + 'Hand').lerp(o.bonePos(n + 'ForeArm'), .25).addScaledVector(f, .045);
          r.mix(H[i], k, a, add(add(V(), s, q), UP, -.6), add(add(V(), s, -q), UP, -.05), f.clone().negate());
        }
      }
    },
  },
  kiss: {
    label: 'Kiss', love: 8, time: 6.4, end: 5.2, gap: (a, b) => a.h.depth.front + b.h.depth.front + .035, offset: 0,
    body(p, r, t, { o, tall, diff }) {
      const k = bump(t, .5, 1.7, 5.0, 5.9), k0 = ease(t / 1.0), m = sin(t * 2.3); lift(p, r);
      p[C.look] = 1 - k * .5; eyes(p, bump(t, 1.0, 1.7, 5.2, 5.8) * .97);
      p[F.pucker] += k * (.42 + .16 * m); p[F.jaw] += k * (.05 + .035 * sin(t * 2.3 + 1)); p[F.smile] += .55 * ease((t - 5.4) / .5) + .2 * k0 * (1 - k);
      p[C.curlL] = p[C.curlR] = .14;
      const lo = Math.min(mouthH(r), mouthH(o)), rise = Math.min(.06, diff * .45);
      if (!tall) tiptoe(p, rise * k);
      // meet nearer the shorter one: the taller one does most of the bending
      const y = lo + lerp(0, diff, .3) + Math.max(0, .01 - diff * .02);
      const mid = r.pos.clone().add(o.pos).multiplyScalar(.5); mid.y = y;
      mid.addScaledVector(r.fwd(), -.003 + .004 * m);
      r.reach = { target: mid, w: k, q: headQ(r.yaw, tall ? clamp(.06 + diff * .7, 0, .5) : clamp(-.06 - diff * .7, -.5, 0), -.30 - .04 * sin(t * 1.3)) };
    },
    hands(H, r, t, { o, tall }) {
      const k = bump(t, .15, 1.1, 5.6, 6.3), s = r.side(), f = r.fwd();
      if (tall) {
        touch(r, H[0], o, 'sideR', add(f, UP, .1), add(add(s, UP, -.6), f, -.4), k);
        touch(r, H[1], o, 'sideL', add(f, UP, .1), add(add(s.negate(), UP, -.6), f, -.4), k);
      } else {
        touch(r, H[0], o, 'topR', add(f, UP, .25), add(add(s, UP, -.7), f, -.2), k);
        touch(r, H[1], o, 'topL', add(f, UP, .25), add(add(s.negate(), UP, -.7), f, -.2), k);
      }
    },
  },
  cheek: {
    label: 'Kiss on the cheek', love: 4, time: 3.4, gap: (a, b) => a.h.depth.front + b.h.depth.front + .07, offset: 0,
    body(p, r, t, { o, lead, tall, diff }) {
      const k = bump(t, .35, 1.2, 1.9, 2.6); lift(p, r);
      if (lead) {
        const a = o.anchor('cheekL'); p[F.pucker] += k * .8; eyes(p, k * .95); p[F.smile] += .6 * ease((t - 2.4) / .4);
        if (!tall) tiptoe(p, Math.min(.07, diff * .5) * k);
        r.reach = { target: a.p.addScaledVector(a.n, .004), w: k, q: headQ(r.yaw + .5, tall ? diff * .8 : -diff * .6, -.12) };
      } else {
        p[C.look] = 1 - k; p[C.turn] -= .28 * k; p[C.tilt] += .12 * k; if (tall) { p[C.bend] += clamp(diff, 0, .35) * .8 * k; }
        p[F.smile] += .35 + .6 * ease((t - 1.1) / .4); p[F.browUp] += bump(t, 1.1, 1.3, 1.9, 2.5) * .7; eyes(p, bump(t, 1.5, 1.8, 2.2, 2.6) * .8);
      }
    },
    hands(H, r, t, { o, lead }) {
      const k = bump(t, .2, 1, 2.2, 3), s = r.side(), f = r.fwd();
      if (lead) touch(r, H[0], o, 'topR', add(f, UP, .2), add(s, UP, -.8), k);
    },
  },
  face: {
    label: 'Caress their face', love: 5, time: 5.5, gap: () => .5, offset: 0,
    body(p, r, t, { o, lead }) {
      const k = bump(t, .3, 1.2, 4.4, 5.2); lift(p, r); p[F.smile] += .4 * k; p[C.curlR] = lerp(.28, .16, k);
      if (lead) { p[C.bend] += .06 * k; p[C.tilt] += .08 * k; } else { p[C.tilt] += -.2 * k; p[C.turn] += -.05 * k; eyes(p, .7 * bump(t, 1.2, 2, 3.8, 4.4)); p[F.browUp] += .25 * k; }
    },
    hands(H, r, t, { o, lead }) {
      const k = bump(t, .1, 1.1, 4.4, 5.3), s = r.side(), f = r.fwd();
      if (lead) touch(r, H[1], o, 'cheekL', add(add(UP, f, .55), s, .1), add(add(s, UP, 1.4), f, .1).negate(), k, V(0, -.02 + sin(t * 1.7) * .012 * k, 0));
      else { const a = o.bonePos('RightForeArm').lerp(o.bonePos('RightHand'), .55).addScaledVector(s, .03).addScaledVector(UP, .03);
        r.mix(H[0], ease((t - 1) / .9) * k, a, add(s, UP, -1), add(add(s.clone().negate(), f, .5), UP, .5), add(UP.clone().negate(), s, -.4)); }
    },
  },
  dance: {
    label: 'Slow dance', love: 7, time: 16, gap: (a, b) => a.h.depth.front + b.h.depth.front + .12, offset: 0, spin: true,
    body(p, r, t, { o, lead, tall, diff, twirl }) {
      const w = t * 2.5, k = ease(t / .8), s = lead ? 1 : -1; lift(p, r);
      const sw = sin(w) * k * s; p[C.hx] += sw * .045; p[C.hrz] += sw * .05; p[C.lean] -= sw * .07; p[C.hy] -= (.015 + .012 * cos(w * 2)) * k; p[C.hry] += .05 * sin(w * .5);
      p[F.smile] += .5 * k; p[C.tilt] += -.07 * k; if (tall) p[C.bend] += clamp(diff, 0, .3) * .25; p[C.curlL] = lead ? .5 : .15; p[C.curlR] = lead ? .15 : .5;
      if (!lead) p[C.look] = 1 - .8 * twirl;
    },
    hands(H, r, t, { o, lead, twirl, tall }) {
      const k = ease((t - .1) / .9), s = r.side(), f = r.fwd(), hold = k * (1 - twirl);
      const A = lead ? r : o, B = lead ? o : r;   // A leads
      const mid = A.pos.clone().add(B.pos).multiplyScalar(.5), As = (r.data.axisSide ||= V()).copy(A.data.baseSide || A.side());
      const low = add(mid, As, .40); low.y = Math.min(A.d.shY + A.crate, B.d.shY + B.crate) + .02 + .015 * sin(t * 2.5);
      const hi = mid.clone().addScaledVector(As, .04); hi.y = B.d.headTop + B.crate + .13; hi.lerp(add(B.pos, UP, hi.y), .6); hi.y = B.d.headTop + B.crate + .13;
      const c = low.lerp(hi, ease(twirl * 1.4));
      if (lead) {
        r.mix(H[0], k, add(c, f, -.012), add(add(s, UP, -.9), f, -.2), add(add(UP, s, .35), f, .3), add(f, s, .2));
        touch(r, H[1], o, 'backUpL', add(s, UP, .15), add(add(s.clone().negate(), UP, -.5), f, .1), hold);
      } else {
        r.mix(H[1], k, add(c, A.fwd(), .012), add(add(As, UP, -.9), A.fwd(), .3), add(add(UP, As, .3), A.fwd(), -.2), A.fwd().negate());
        touch(r, H[0], o, 'topR', add(f, UP, .2), add(add(s, UP, -.6), f, -.1), hold);
      }
    },
  },
  five: {
    label: 'High five', love: 2, time: 1.7, gap: () => .74, offset: 0,
    body(p, r, t) { const k = bump(t, 0, .35, .8, 1.5), c = bump(t, .3, .48, .6, .9); p[C.twist] += -.25 * k + .5 * c; p[C.bend] += .08 * c; p[F.smile] += .9 * k; p[F.jaw] += .25 * k; p[F.browUp] += .5 * k; p[C.curlR] = .05; },
    hands(H, r, t, { o }) {
      const k = bump(t, 0, .3, .85, 1.5), c = bump(t, .28, .5, .62, .9), f = r.fwd(), s = r.side();
      const m = r.pos.clone().add(o.pos).multiplyScalar(.5); m.y = Math.min(r.d.shY, o.d.shY) + .27;
      m.addScaledVector(f, lerp(-.26, -.008, c)).addScaledVector(s, lerp(-.12, 0, c)); r.mix(H[1], k, m, add(s, UP, .8).negate(), UP, f);
    },
  },
  cuddle: {
    label: 'Cuddle up', love: 7, time: 14, seat: true,
    body(p, r, t, { o, left, seat, diff }) {
      const k = ease(t / 1.0), s = left ? 1 : -1, br = sin(t * 1.3); r.freeFeet = true;
      const k0 = r.h.scale, shin = r.d.ankleY + r.h.rest.LeftLeg.distanceTo(r.h.rest.LeftFoot);
      p[C.hy] = (seat.h + .098 * k0 - r.h.soleDrop) - r.h.rest.Hips.y; p[C.hz] = -.06; p[C.hx] = 0; p[C.hrx] = -.16; p[C.hrz] = 0; p[C.hry] = s * .1; p[C.lean] = 0;
      const fz = Math.min(.5, .30 + shin * .25);
      const kn = r.style ? .035 : .1; p[C.LF] = kn; p[C.RF] = -kn; p[C.LF + 2] = fz + (left ? .06 : 0); p[C.RF + 2] = fz + (left ? 0 : .07); p[C.LF + 4] = r.style ? -.04 : .14; p[C.RF + 4] = r.style ? .04 : -.14;
      p[C.bend] = .1 + .012 * br; p[F.smile] += .5; p[C.look] = .35;
      if (left) { p[C.lean] = -.05; p[C.tilt] = -.2 * k; p[C.nod] = .05; }
      else { p[C.lean] = .30 * k; p[C.tilt] = .34 * k; p[C.look] = .1; p[C.nod] = .1; p[C.hx] = -.03; eyes(p, .85 * bump((t + 2) % 11, 4, 5, 9, 10)); }
      p[C.curlL] = p[C.curlR] = .22;
    },
    hands(H, r, t, { o, left }) {
      const k = ease((t - .3) / 1), s = r.side(), f = r.fwd();
      const lap = (h, side, q) => { const a = r.bonePos(side + 'UpLeg').lerp(r.bonePos(side + 'Leg'), .62).addScaledVector(UP, .085).addScaledVector(s, -q * .02); r.mix(h, 1, a, add(add(V(), s, q), UP, -.5), add(f, s, -q * .5), UP.clone().negate()); };
      if (left) {
        const a = o.bonePos('LeftArm').addScaledVector(s, .045).addScaledVector(UP, -.03).addScaledVector(f, -.01);
        a.y += sin(t * 1.5) * .02;
        r.mix(H[0], k, a, add(add(s, UP, .5), f, -1), add(add(UP.clone().negate(), f, .7), s, .15), s.clone().negate()); lap(H[1], 'Right', -1);
      } else { touch(r, H[1], o, 'chest', add(add(s.clone().negate(), UP, .35), f, 0), add(add(f, UP, -.8), s, -.1), k, s.clone().multiplyScalar(.09).addScaledVector(UP, -.05)); if (r.h.skirt) {
          const a = r.bonePos('LeftUpLeg').lerp(r.bonePos('LeftLeg'), .66).lerp(r.bonePos('RightUpLeg').lerp(r.bonePos('RightLeg'), .66), .5).addScaledVector(UP, .085);
          r.mix(H[0], 1, a, add(s, UP, -.5), add(f, s, -.9), UP.clone().negate());
        } else lap(H[0], 'Left', 1); }
    },
  },
};

/** Holding hands works while walking, so it rides on top of locomotion. */
export const HOLD = {
  body(p, r, t, { left }) { p[left ? C.curlL : C.curlR] = .75; p[F.smile] += .3; p[C.lean] += (left ? -.02 : .02); },
  hands(H, r, t, { o, left }) {
    const L = left ? r : o, R = left ? o : r, k = ease(t / .5), a = L.bonePos('LeftArm').lerp(R.bonePos('RightArm'), .5), s = r.side(), f = r.fwd();
    a.y = (L.pos.y + (L.d.shY + R.d.shY) / 2) - Math.min(L.d.arm, R.d.arm) * .97; a.addScaledVector(f, .06 + .05 * r.walkW * sin(L.phase * 2 * PI));
    const q = left ? 1 : -1; r.mix(H[left ? 0 : 1], k, a.addScaledVector(s, -q * .012), add(add(V(), s, q * .3), f, -1), add(UP.clone().negate(), f, .35), add(V(), s, q));
  },
};

// ---------------------------------------------------------------- on your own
const front = (r, s, x, y, z) => { const k = s === 'L' ? 1 : -1; return r.toWorld(V(k * x, r.d.shY + r.B[C.hy] + y, z)); };
export const SOLO = {
  wave: { time: 2.2,
    body(p, r, t) { const k = bump(t, 0, .35, 1.7, 2.2); p[C.lean] += .07 * k; p[C.tilt] += .1 * k; p[F.smile] += .8 * k; p[F.browUp] += .4 * k; p[C.curlR] = .08; },
    hands(H, r, t) { const k = bump(t, 0, .4, 1.6, 2.2), w = sin(t * 13) * .3; r.mix(H[1], k, front(r, 'R', .34 - w * .22, .2, .2), add(r.side(), UP, 1.2).negate(), add(UP, r.side(), w * 1.4), r.fwd()); } },
  blowkiss: { time: 2.6,
    body(p, r, t) { const k = bump(t, 0, .4, 1.1, 1.6), g = bump(t, 1.1, 1.4, 2, 2.6); p[F.pucker] += .9 * k; eyes(p, bump(t, .3, .6, .95, 1.2)); p[C.bend] += .08 * g; p[C.tilt] += .1 * g; p[F.smile] += .7 * g; p[C.curlR] = .06; },
    hands(H, r, t) {
      const k = bump(t, 0, .45, 2, 2.6), g = ease((t - 1.05) / .45), f = r.fwd(), s = r.side(), a = r.mouth().addScaledVector(f, .03);
      const b = front(r, 'R', .06, .08, .5); r.mix(H[1], k, a.lerp(b, g), add(s, UP, .9).negate(), add(add(UP, f, g * 1.6), s, .35 * (1 - g)), add(f.clone().multiplyScalar(-1 + g), UP, g)); } },
  talk: { time: 2.6,
    body(p, r, t) { const k = bump(t, 0, .25, 2.2, 2.6); p[F.jaw] += k * (.16 + .16 * sin(t * 17) * sin(t * 5.3)); p[F.browUp] += k * .4; p[C.nod] += k * .05 * sin(t * 7); p[C.tilt] += .06 * k * sin(t * 2.7); p[C.bend] += .04 * k; p[F.smile] += .25 * k; },
    hands(H, r, t) { const k = bump(t, 0, .35, 2, 2.6), f = r.fwd(), s = r.side(), g = sin(t * 6) * .04; r.mix(H[1], k, front(r, 'R', .24, -.26 + g, .3), add(s, UP, 1).negate(), add(add(f, s, .1), UP, .35), add(UP, s, .5)); r.mix(H[0], k * .8, front(r, 'L', .25, -.3 - g, .26), add(s, UP, -1), add(add(f, s, -.1), UP, .3), add(UP, s, -.5)); } },
  roast: { time: 2.8,
    body(p, r, t) { const k = bump(t, 0, .25, 2.3, 2.8); p[F.jaw] += k * (.2 + .2 * sin(t * 19) * sin(t * 6)); p[F.browDown] += .55 * k; p[F.smile] += .5 * k; p[C.bend] += .1 * k; p[C.tilt] += .12 * k * sin(t * 5); p[C.hrz] += .07 * k; p[C.curlR] = .85 * k; p[C.curlL] = .3; },
    hands(H, r, t) { const k = bump(t, 0, .3, 2.2, 2.8), f = r.fwd(), s = r.side(), g = sin(t * 9) * .035; r.mix(H[1], k, front(r, 'R', .14, -.1 + g, .42), add(s, UP, 1).negate(), add(f, UP, .15), add(UP.clone().negate(), s, .3)); const a = r.anchor('sideL'); r.mix(H[0], k, a.p, add(s, f, -.4), add(add(f, UP, -.5), s, -.3), s.clone().negate()); } },
  laugh: { time: 2.6,
    body(p, r, t) { const k = bump(t, 0, .25, 1.9, 2.6), j = Math.abs(sin(t * 10)); p[F.jaw] += k * (.35 + .25 * j); p[F.smile] += k; eyes(p, .6 * k); p[C.bend] += k * (.12 + .05 * j); p[C.nod] -= .2 * k; p[C.hy] -= .02 * k * j; },
    hands(H, r, t) { const k = bump(t, 0, .4, 1.9, 2.6), a = r.anchor('belly'), s = r.side(); r.mix(H[0], k, a.p.addScaledVector(a.n, .02), add(s, UP, -.5), s.clone().negate(), r.fwd().negate()); } },
  ouch: { time: 2.4,
    body(p, r, t) { const k = bump(t, 0, .2, 1.8, 2.4); p[F.frown] += k; p[F.browUp] += .6 * k; p[F.jaw] += .3 * bump(t, 0, .15, .5, .9); p[C.nod] += .1 * k; p[C.bend] += .05 * k; p[C.tilt] += -.14 * k; },
    hands(H, r, t) { const k = bump(t, 0, .35, 1.8, 2.4), a = r.anchor('chest'), s = r.side(); r.mix(H[1], k, a.p.addScaledVector(a.n, .015), add(s, UP, .5).negate(), add(s, UP, .3), r.fwd().negate()); } },
  shy: { time: 2.6,
    body(p, r, t) { const k = bump(t, 0, .4, 1.9, 2.6); p[C.look] = 1 - .7 * k; p[C.nod] += .28 * k; p[C.turn] += .3 * k; p[C.tilt] += .14 * k; p[F.smile] += .85 * k; p[C.hry] += .15 * sin(t * 3) * k; p[C.lean] += .05 * k; },
    hands(H, r, t) { const k = bump(t, 0, .5, 1.9, 2.6), s = r.side(), f = r.fwd(), a = front(r, 'L', 0, -.42, .19); r.mix(H[0], k, a, add(s, UP, -.6), add(s.clone().negate(), UP, -.7), f.clone().negate()); r.mix(H[1], k, add(a, f, .02), add(s, UP, .6).negate(), add(s, UP, -.7), f.clone().negate()); } },
  shake: { time: 1.7,
    body(p, r, t) { const k = bump(t, 0, .2, 1.2, 1.7); p[C.turn] += .3 * sin(t * 9) * k; p[F.browUp] += .3 * k; p[F.smile] += .2 * k; },
    hands(H, r, t) { const k = bump(t, 0, .3, 1.2, 1.7), s = r.side(); for (const [i, q, n] of [[0, 1, 'L'], [1, -1, 'R']]) r.mix(H[i], k, front(r, n, .22, -.2, .28), add(add(V(), s, q), UP, -1), add(UP, r.fwd(), .3), r.fwd()); } },
  cheer: { time: 2.4,
    body(p, r, t) { const k = bump(t, 0, .25, 1.9, 2.4), j = Math.abs(sin(t * 6)); p[C.hy] += k * (.045 * j - .03); for (const o of [C.LF, C.RF]) { p[o + 3] += .35 * j * k; p[o + 1] += .035 * j * k; } p[F.smile] += k; p[F.jaw] += .4 * k; p[C.nod] -= .12 * k; p[C.curlL] = p[C.curlR] = .9; },
    hands(H, r, t) { const k = bump(t, 0, .25, 1.9, 2.4), s = r.side(), j = sin(t * 12) * .04; for (const [i, q, n] of [[0, 1, 'L'], [1, -1, 'R']]) r.mix(H[i], k, front(r, n, .27, .42 + j, .06), add(add(V(), s, q), r.fwd(), .3), UP, r.fwd()); } },
  // free-style dancing; data.move is the last arrow hit in the dance battle
  groove: { time: 1e9,
    body(p, r, t, d) {
      const w = t * (d.bpm || 112) / 60 * PI, b = Math.abs(sin(w)), s = sin(w), k = ease(t / .4), m = d.move, a = m != null ? bump(t - d.at, 0, .14, .32, .62) : 0;
      p[C.hy] -= k * (.03 + .035 * b); p[C.hx] += k * .05 * s; p[C.hrz] += k * .09 * s; p[C.lean] -= k * .1 * s; p[C.twist] += k * .16 * sin(w * .5); p[C.nod] += .07 * b; p[F.smile] += .6; p[C.LF] += .06; p[C.RF] -= .06;
      p[C.LF + 3] += .28 * Math.max(0, -s) * k; p[C.RF + 3] += .28 * Math.max(0, s) * k; p[C.curlL] = p[C.curlR] = .5;
      if (m === 0) { p[C.lean] -= .28 * a; p[C.hx] -= .06 * a; } if (m === 3) { p[C.lean] += .28 * a; p[C.hx] += .06 * a; }
      if (m === 1) { p[C.hy] -= .17 * a; p[C.bend] += .2 * a; } if (m === 2) { p[C.hy] += .03 * a; p[C.bend] -= .1 * a; p[C.nod] -= .2 * a; }
    },
    hands(H, r, t, d) {
      const w = t * (d.bpm || 112) / 60 * PI, s = r.side(), f = r.fwd(), k = ease(t / .5), m = d.move, a = m != null ? bump(t - d.at, 0, .14, .32, .62) : 0;
      for (const [i, q, n] of [[0, 1, 'L'], [1, -1, 'R']]) {
        const c = sin(w + (i ? PI : 0)); r.mix(H[i], k, front(r, n, .25, -.22 + .09 * c, .24 + .06 * c), add(add(V(), s, q), UP, -.7), add(add(f, UP, .7), s, -q * .3), add(V(), s, -q));
        if (!a) continue;
        if (m === 2) r.mix(H[i], a, front(r, n, .2, .5, .08), add(add(V(), s, q), f, .3), UP, f);
        if (m === 1) r.mix(H[i], a, front(r, n, -.02, -.25, .3), add(add(V(), s, q), UP, .1), add(add(V(), s, -q), UP, .3), f.clone().negate());
        if ((m === 0) === (q > 0) && (m === 0 || m === 3)) r.mix(H[i], a, front(r, n, .62, .22, .1), add(UP.clone().negate(), s, q * .2), add(add(V(), s, q), UP, .35), f);
      }
    } },
};
