// Procedural animation. A motion only says where hips, feet, hands and head
// should be; inverse kinematics works out the joints. That is what lets a hug
// or a kiss land properly on any two body sizes.
import * as THREE from '../vendor/three.module.min.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const bump = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)));
const angDiff = a => Math.atan2(Math.sin(a), Math.cos(a));
const { sin, cos, PI } = Math;

// pose channels
export const C = { hx: 0, hy: 1, hz: 2, hrx: 3, hry: 4, hrz: 5, bend: 6, twist: 7, lean: 8, nod: 9, turn: 10, tilt: 11, look: 12,
  LF: 13, RF: 18, face: 23, curlL: 31, curlR: 32, lift: 33, N: 34 };
export const F = { blinkL: 23, blinkR: 24, smile: 25, jaw: 26, pucker: 27, browUp: 28, browDown: 29, frown: 30 };

const _m = new THREE.Matrix4(), _x = V(), _y = V(), _z = V();
/** Rotation whose first axis is `d` and whose second lies towards `p`. */
function basis(d, p, out = Q()) {
  _x.copy(d).normalize(); _y.copy(p).addScaledVector(_x, -p.dot(_x));
  if (_y.lengthSq() < 1e-8) _y.set(.01, .02, 1).addScaledVector(_x, -_x.z);
  _y.normalize(); _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
const aim = (d0, p0, d, p) => basis(d, p).multiply(basis(d0, p0).invert());

/** Two-bone IK: returns the middle joint for a limb from S to T bending towards pole. */
function middle(S, T, a, b, pole) {
  const d = T.clone().sub(S); let L = d.length(); d.divideScalar(L || 1);
  const Lc = clamp(L, Math.abs(a - b) + .02, (a + b) * .9985);
  const x = (a * a - b * b + Lc * Lc) / (2 * Lc), h = Math.sqrt(Math.max(0, a * a - x * x));
  const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return { mid: S.clone().addScaledVector(d, x).addScaledVector(p, h), end: S.clone().addScaledVector(d, Lc) };
}

const SIDE = { L: 'Left', R: 'Right' };
// anchor -> [bone, outward normal in bone space]
const ANCHOR = {
  mouth: ['Head', 0, 0, 1], cheekL: ['Head', .9, 0, .45], cheekR: ['Head', -.9, 0, .45],
  backUpL: ['Spine2', 0, 0, -1], backUpR: ['Spine2', 0, 0, -1], backLowL: ['Spine1', 0, 0, -1], backLowR: ['Spine1', 0, 0, -1],
  sideL: ['Spine', 1, 0, 0], sideR: ['Spine', -1, 0, 0], belly: ['Spine', 0, 0, 1], chest: ['Spine2', 0, 0, 1],
  topL: ['Spine2', .15, 1, 0], topR: ['Spine2', -.15, 1, 0],
};

export class Rig {
  constructor(human) {
    this.h = human; this.root = human.root;
    this.pos = V(); this.yaw = 0; this.speed = 0; this.turnRate = 0; this.phase = Math.random();
    this.B = new Float32Array(C.N); this.offB = new Float32Array(C.N); this.offH = [new Float32Array(12), new Float32Array(12)];
    this.outH = [new Float32Array(12), new Float32Array(12)];
    this.offT = 1; this.offD = .4; this.t = Math.random() * 50; this.motion = null; this.mt = 0;
    this.lookAt = null; this.gaze = V(); this.lookYaw = 0; this.lookPitch = 0; this.blinkIn = 2; this.blink = 0; this.sacc = [0, 0, 1];
    this.mood = .3; this.blush = 0; this.reach = null; this.first = true; this.feet = null; this.style = human.cfg.sex === 'female' ? 1 : 0;
    this.crate = 0;
  }
  get d() { return this.h.dim; }
  fwd(o = V()) { return o.set(sin(this.yaw), 0, cos(this.yaw)); }
  side(o = V()) { return o.set(cos(this.yaw), 0, -sin(this.yaw)); }   // character's left
  toWorld(v) { return v.applyAxisAngle(_y.set(0, 1, 0), this.yaw).add(this.root.position); }
  bonePos(n, o = V()) { return o.setFromMatrixPosition(this.h.bone[n].matrixWorld); }
  mouth() { return this.h.anchor.mouth.clone().applyMatrix4(this.h.bone.Head.matrixWorld); }
  /** World position + outward normal of a contact point. */
  anchor(n) {
    const [b, x, y, z] = ANCHOR[n], B = this.h.bone[b];
    return { p: this.h.anchor[n].clone().applyMatrix4(B.matrixWorld), n: V(x, y, z).applyQuaternion(B.getWorldQuaternion(Q())).normalize() };
  }

  play(motion, blend = .45, data = {}) { this.motion = motion; this.data = data; this.mt = 0; this.pend = blend; }

  // ------------------------------------------------------------ frame, part 1: body, legs, head
  stepBody(dt) {
    this.dt = dt; this.t += dt; this.mt += dt;
    const p = this.nB ||= new Float32Array(C.N); p.fill(0); this.reach = null;
    p[C.look] = 1; p[F.browUp] = .14; p[C.curlL] = p[C.curlR] = .28;
    this.baseFeet(p); this.locomotion(p, dt);
    this.motion?.body?.(p, this, this.mt, this.data);
    this.stepFeet(p, dt);
    if (this.pend != null) {
      // Inertialisation: keep the visible pose, then let the difference fade out.
      if (!this.first) for (let i = 0; i < C.N; i++) this.offB[i] = this.B[i] - p[i];
      this.offD = this.pend; this.offT = 0; this.pendH = !this.first; this.pend = null;
    }
    this.offT += dt;
    const w = 1 - ease(this.offT / this.offD);
    for (let i = 0; i < C.N; i++) this.B[i] = p[i] + this.offB[i] * w;
    this.applyBody(this.B, dt);
  }

  baseFeet(p) {
    const R = this.h.rest, st = this.style;
    for (const [o, s, u] of [[C.LF, 1, 'Left'], [C.RF, -1, 'Right']]) {
      p[o] = R[u + 'UpLeg'].x * (st ? .82 : 1.12); p[o + 1] = R[u + 'Foot'].y; p[o + 2] = s * (st ? .035 : .02); p[o + 3] = 0; p[o + 4] = s * (st ? .16 : .24);
    }
  }

  locomotion(p, dt) {
    const v = this.speed, w = this.walkW = ease(v / .55), leg = this.d.leg, t = this.t;
    // idle: breathing and slow weight shifts
    const br = sin(t * 1.55), sh = sin(t * .43) * .75 + sin(t * .19 + 1) * .5, iw = 1 - w;
    p[C.hy] += -.012 * this.h.scale; p[C.bend] += .012 * br * iw; p[C.nod] += -.008 * br;
    p[C.hx] += .03 * sh * iw; p[C.hrz] += (this.style ? .05 : .028) * sh * iw; p[C.lean] -= (this.style ? .06 : .035) * sh * iw; p[C.hry] += .05 * sin(t * .31) * iw;
    if (w <= 0) return;
    const run = clamp((v - 1.7) / 1.3), T = lerp(lerp(1.28, .98, clamp(v / 1.6)), .66, run) * Math.sqrt(leg / .85), sf = lerp(.61, .4, run), L = v * T * sf;
    this.phase = (this.phase + dt / T) % 1;
    const ph = this.phase, R = this.h.rest;
    for (const [o, off, s, u] of [[C.LF, 0, 1, 'Left'], [C.RF, .5, -1, 'Right']]) {
      const q = (ph + off) % 1, F0 = R[u + 'Foot'], ball = R[u + 'ToeBase'].z - F0.z; let z, y = 0, pit;
      const hs = -.34 * (1 - run * .7), po = .78;
      if (q < sf) { const k = q / sf; z = L * (.5 - k); pit = k < .16 ? hs * (1 - k / .16) : k > .62 ? po * ease((k - .62) / .38) : 0; }
      else { const k = (q - sf) / (1 - sf); z = lerp(-L / 2, L / 2, ease(k)); y = (.045 + .1 * run) * sin(PI * k) * leg; pit = k < .6 ? lerp(po, 0, ease(k / .6)) : lerp(0, hs, ease((k - .6) / .4)); }
      // pitch around the ball of the foot (push-off) or the heel (landing)
      const pz = pit > 0 ? ball : -.045, a = [-pz, F0.y];
      const ry = a[1] * cos(pit) - a[0] * sin(pit), rz = a[1] * sin(pit) + a[0] * cos(pit);
      const tx = F0.x * lerp(this.style ? .55 : .85, .5, run);
      p[o] = lerp(p[o], tx, w); p[o + 1] = lerp(p[o + 1], ry + y, w); p[o + 2] = lerp(p[o + 2], z + pz + rz, w); p[o + 3] = pit * w; p[o + 4] *= 1 - w * .7;
    }
    const a = ph * 2 * PI, f = this.style;
    p[C.hy] += w * (-.022 - .02 * v * .6 + .018 * cos(2 * a - 2.6) * (1 + run * 1.6)) * leg;
    p[C.hx] += w * .02 * sin(a + .6); p[C.hrz] += w * (.035 + .045 * f) * sin(a + .5); p[C.hry] += w * -.12 * cos(a + .1); p[C.hrx] += w * (.03 + run * .16);
    p[C.twist] += w * (.2 + run * .1) * cos(a + .1); p[C.lean] -= w * (.03 + .04 * f) * sin(a + .5); p[C.bend] += w * (.02 + run * .06); p[C.nod] -= w * run * .12;
  }

  /** Feet stay planted in the world and take real steps when the body turns or drifts. */
  stepFeet(p, dt) {
    const w = this.walkW || 0, r = this.root.position;
    const ideal = o => this.toLocalFoot(p, o);
    if (!this.feet || w > .02 || this.freeFeet) {
      this.feet = [C.LF, C.RF].map(o => ({ ...ideal(o), k: 1 })); this.last = 0; this.freeFeet = false; return;
    }
    const busy = this.feet.some(f => f.k < 1), fast = this.stepTime || .3, need = this.stepAt || .11;
    this.feet.forEach((f, i) => {
      const o = [C.LF, C.RF][i], g = ideal(o);
      if (f.k < 1) {
        f.k = Math.min(1, f.k + dt / fast); const e = ease(f.k);
        f.x = lerp(f.fx, g.x, e); f.z = lerp(f.fz, g.z, e); f.yaw = f.fyaw + angDiff(g.yaw - f.fyaw) * e;
        p[o + 1] += .045 * sin(PI * f.k); p[o + 3] += .3 * sin(PI * f.k);
      } else if (!busy && (Math.hypot(f.x - g.x, f.z - g.z) > need || Math.abs(angDiff(f.yaw - g.yaw)) > .38) && (this.last !== i || Math.hypot(f.x - g.x, f.z - g.z) > need * 1.6)) {
        if (!this.feet.some(q => q.k < 1)) { f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; f.k = 0; this.last = i; }
      }
      const dx = f.x - this.pos.x, dz = f.z - this.pos.z, c = cos(this.yaw), s = sin(this.yaw);
      p[o] = dx * c - dz * s; p[o + 2] = dx * s + dz * c; p[o + 4] = angDiff(f.yaw - this.yaw);
    });
  }
  toLocalFoot(p, o) {
    const c = cos(this.yaw), s = sin(this.yaw), x = p[o], z = p[o + 2];
    return { x: this.pos.x + x * c + z * s, z: this.pos.z - x * s + z * c, yaw: this.yaw + p[o + 4] };
  }

  applyBody(p, dt) {
    const { bone: b, rest: R } = this.h;
    this.root.position.set(this.pos.x, this.pos.y + p[C.lift] + this.h.soleDrop, this.pos.z); this.root.rotation.y = this.yaw;
    const eu = (o, x, y, z) => o.quaternion.setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
    b.Hips.position.set(R.Hips.x + p[C.hx], R.Hips.y + p[C.hy], R.Hips.z + p[C.hz]);
    eu(b.Hips, p[C.hrx], p[C.hry], p[C.hrz]);
    for (const [n, k] of [['Spine', .3], ['Spine1', .35], ['Spine2', .35]]) eu(b[n], p[C.bend] * k, p[C.twist] * k, p[C.lean] * k);
    this.look(p, dt);
    // legs, in root space
    const hq = b.Hips.quaternion, hp = b.Hips.position;
    for (const [o, s] of [[C.LF, 'Left'], [C.RF, 'Right']]) {
      const S = R[s + 'UpLeg'].clone().sub(R.Hips).applyQuaternion(hq).add(hp), T = V(p[o], p[o + 1], p[o + 2]);
      const a = R[s + 'UpLeg'].distanceTo(R[s + 'Leg']), c = R[s + 'Leg'].distanceTo(R[s + 'Foot']), y = p[o + 4] * .8 + p[C.hry] * .3;
      const pole = V(sin(y), .15, cos(y)), m = middle(S, T, a, c, pole);
      const d1 = m.mid.clone().sub(S), d2 = m.end.clone().sub(m.mid), z = V(0, 0, 1);
      const q1 = aim(R[s + 'Leg'].clone().sub(R[s + 'UpLeg']), z, d1, pole), q2 = aim(R[s + 'Foot'].clone().sub(R[s + 'Leg']), z, d2, pole);
      const qf = Q().setFromEuler(new THREE.Euler(p[o + 3], p[o + 4], 0, 'YXZ'));
      b[s + 'UpLeg'].quaternion.copy(hq).invert().multiply(q1);
      b[s + 'Leg'].quaternion.copy(q1).invert().multiply(q2);
      b[s + 'Foot'].quaternion.copy(q2).invert().multiply(qf);
      eu(b[s + 'ToeBase'], -clamp(p[o + 3], 0, .7), 0, 0);
    }
    this.root.updateMatrixWorld(true);
    if (this.reach) this.reachMouth(this.reach);
    this.faceStep(p, dt);
  }

  look(p, dt) {
    const { bone: b } = this.h; let y = 0, x = 0;
    if (this.lookAt && p[C.look] > .01) {
      const e = V(this.pos.x, this.root.position.y + this.d.mouthY + .06, this.pos.z), d = this.lookAt.clone().sub(e);
      const chest = this.yaw + p[C.hry] + p[C.twist];
      y = angDiff(Math.atan2(d.x, d.z) - chest); if (Math.abs(y) > 1.9) y = 0;
      y = clamp(y, -1.15, 1.15); x = clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -.6, .6) - (p[C.bend] + p[C.hrx]) * .8;
    }
    const k = 1 - Math.exp(-dt * 6), w = p[C.look];
    this.lookYaw += (y * w - this.lookYaw) * k; this.lookPitch += (x * w - this.lookPitch) * k;
    const Y = this.lookYaw * .85 + p[C.turn], X = this.lookPitch * .85 + p[C.nod], Z = p[C.tilt] - p[C.lean] * .4 * (1 - Math.min(1, Math.abs(p[C.tilt]) * 5));
    b.Neck.quaternion.setFromEuler(new THREE.Euler(X * .4, Y * .4, Z * .45, 'YXZ'));
    b.Head.quaternion.setFromEuler(new THREE.Euler(X * .6, Y * .6, Z * .55, 'YXZ'));
  }

  /** Bend the spine until the lips are at a world point, with the head at a given angle. */
  reachMouth({ target, q, w, off }) {
    const b = this.h.bone, want = target.clone().sub((off || this.h.anchor.mouth).clone().applyQuaternion(q));
    const start = this.bonePos('Head'), goal = start.lerp(want, w);
    // hips carry part of the reach so the back doesn't fold
    const e0 = goal.clone().sub(this.bonePos('Head')); e0.y = clamp(e0.y, -.14, .015);
    const mv = e0.multiplyScalar(.35).applyAxisAngle(V(0, 1, 0), -this.yaw); mv.x = clamp(mv.x, -.06, .06); mv.z = clamp(mv.z, -.08, .08);
    b.Hips.position.add(mv); this.fixLegs(mv);
    this.root.updateMatrixWorld(true);
    for (let it = 0; it < 7; it++) for (const n of ['Neck', 'Spine2', 'Spine1', 'Spine']) {
      const B = b[n], o = this.bonePos(n), a = this.bonePos('Head').sub(o), g = goal.clone().sub(o);
      const dq = Q().setFromUnitVectors(a.normalize(), g.normalize()), k = n === 'Neck' ? .35 : .55;
      const pw = B.parent.getWorldQuaternion(Q()), qw = B.getWorldQuaternion(Q());
      dq.slerp(Q(), 1 - k); B.quaternion.copy(pw.invert().multiply(dq.multiply(qw)));
      B.updateMatrixWorld(true);
    }
    const nq = b.Neck.getWorldQuaternion(Q()), hq = b.Head.getWorldQuaternion(Q()).slerp(q, w);
    b.Head.quaternion.copy(nq.invert().multiply(hq)); b.Head.updateMatrixWorld(true);
    this.miss = this.bonePos('Head').distanceTo(goal);
  }
  fixLegs(mv) {   // re-solve legs after the hips moved, feet stay put
    const { bone: b, rest: R } = this.h, p = this.B, hq = b.Hips.quaternion, hp = b.Hips.position;
    for (const [o, s] of [[C.LF, 'Left'], [C.RF, 'Right']]) {
      const S = R[s + 'UpLeg'].clone().sub(R.Hips).applyQuaternion(hq).add(hp), T = V(p[o], p[o + 1], p[o + 2]), y = p[o + 4] * .8 + p[C.hry] * .3, pole = V(sin(y), .15, cos(y));
      const m = middle(S, T, R[s + 'UpLeg'].distanceTo(R[s + 'Leg']), R[s + 'Leg'].distanceTo(R[s + 'Foot']), pole), z = V(0, 0, 1);
      const q1 = aim(R[s + 'Leg'].clone().sub(R[s + 'UpLeg']), z, m.mid.clone().sub(S), pole), q2 = aim(R[s + 'Foot'].clone().sub(R[s + 'Leg']), z, m.end.clone().sub(m.mid), pole);
      b[s + 'UpLeg'].quaternion.copy(hq).invert().multiply(q1); b[s + 'Leg'].quaternion.copy(q1).invert().multiply(q2);
      b[s + 'Foot'].quaternion.copy(q2).invert().multiply(Q().setFromEuler(new THREE.Euler(p[o + 3], p[o + 4], 0, 'YXZ')));
    }
  }

  faceStep(p, dt) {
    this.blinkIn -= dt; if (this.blinkIn < 0) { this.blink = 1; this.blinkIn = 1.6 + Math.random() * 4; }
    this.blink = Math.max(0, this.blink - dt / .17);
    const bl = sin(PI * Math.min(1, this.blink)), e = this.h.expr;
    for (let i = 0; i < 8; i++) e[i] = clamp(p[C.face + i], 0, 1.1);
    e[0] = Math.max(e[0], bl); e[1] = Math.max(e[1], bl); e[2] = clamp(e[2] + this.mood * (1 - e[7]) * (1 - e[4]));
    this.h.setExpr(e);
    // eyes: aim at the partner, with small darting movements
    this.sacc[2] -= dt; if (this.sacc[2] < 0) this.sacc = [(Math.random() - .5) * .16, (Math.random() - .5) * .07, .5 + Math.random() * 1.7];
    let y = this.sacc[0], x = this.sacc[1];
    if (this.lookAt) {
      const l = this.lookAt.clone().applyMatrix4(this.h.bone.Head.matrixWorld.clone().invert()).sub(this.h.anchor.eyes);
      if (l.z > .05) { y = clamp(Math.atan2(l.x, l.z), -.42, .42) + y * .3; x = clamp(-Math.atan2(l.y, l.z), -.25, .25) + x * .3; }
    }
    this.gaze.x = lerp(this.gaze.x, x, .35); this.gaze.y = lerp(this.gaze.y, y, .35);
    for (const s of ['LeftEye', 'RightEye']) this.h.bone[s].quaternion.setFromEuler(new THREE.Euler(this.gaze.x, this.gaze.y, 0, 'YXZ'));
  }

  // ------------------------------------------------------------ frame, part 2: hands (partner's body is already posed)
  stepHands() {
    const H = this.nH ||= [new Float32Array(12), new Float32Array(12)];
    this.idleHand(H[0], 'L'); this.idleHand(H[1], 'R');
    this.motion?.hands?.(H, this, this.mt, this.data);
    if (this.pendH) { for (const i of [0, 1]) for (let k = 0; k < 12; k++) this.offH[i][k] = this.outH[i][k] - H[i][k]; this.pendH = false; }
    const w = 1 - ease(this.offT / this.offD);
    for (const i of [0, 1]) {
      for (let k = 0; k < 12; k++) this.outH[i][k] = H[i][k] + this.offH[i][k] * w;
      this.applyArm(i ? 'R' : 'L', this.outH[i], this.B[i ? C.curlR : C.curlL]);
    }
    this.first = false;
  }

  local(v) { return v.clone().sub(this.root.position).applyAxisAngle(V(0, 1, 0), -this.yaw); }
  dir(v) { return v.clone().applyAxisAngle(V(0, 1, 0), -this.yaw); }
  /** Set a hand goal from world vectors: palm position, elbow direction, finger direction, palm normal. */
  put(h, p, e, f, n) { [this.local(p), this.dir(e), this.dir(f), this.dir(n)].forEach((v, i) => { h[i * 3] = v.x; h[i * 3 + 1] = v.y; h[i * 3 + 2] = v.z; }); }
  /** Same, blended over whatever is already in h. */
  mix(h, w, p, e, f, n) { const o = this._o ||= new Float32Array(12); this.put(o, p, e, f, n); for (let i = 0; i < 12; i++) h[i] = lerp(h[i], o[i], w); }
  shoulder(s) { return this.local(this.bonePos(SIDE[s] + 'Arm')); }

  idleHand(h, s) {
    const k = s === 'L' ? 1 : -1, S = this.shoulder(s), A = this.d.arm + .07, w = this.walkW || 0, v = this.speed, run = clamp((v - 1.7) / 1.3);
    const a = this.phase * 2 * PI + (s === 'L' ? PI : 0), sw = w * (cos(a - .15) * (.36 + .12 * v) + .06), t = this.t;
    const out = .065 + .015 * sin(t * .7 + k) + (1 - w) * .02, ben = w * (.18 + .1 * Math.max(0, cos(a))) + run * 1.15 + .12;
    // forward swing also bends the elbow
    const L = A * lerp(.985, .62, clamp(ben - .12)), z = S.z + sin(sw) * L + .03 + run * .16, y = S.y - cos(sw) * L + run * .06;
    const f = V(k * -.06, -1, .1 + sw * .9 + run * 1.4).normalize();
    [S.x + k * out * (1 - run * .5), y, z, k * .35, -.1, -1, f.x, f.y, f.z, -k, -.12, .1 - run * .1].forEach((q, i) => h[i] = q);
  }

  applyArm(s, h, curl) {
    const n = SIDE[s], { bone: b, rest: R } = this.h, k = s === 'L' ? 1 : -1, rq = Q().setFromAxisAngle(V(0, 1, 0), this.yaw);
    const W = i => V(h[i], h[i + 1], h[i + 2]).applyQuaternion(rq);
    const palm = W(0).add(this.root.position), pole = W(3).normalize(), f = W(6).normalize(), nn = W(9);
    // hand frame from the rest pose: fingers and palm normal
    const rf = R[n + 'HandMiddle1'].clone().sub(R[n + 'Hand']), plen = rf.length() * .85; rf.normalize();
    const rn = V().crossVectors(R[n + 'HandIndex1'].clone().sub(R[n + 'Hand']), R[n + 'HandPinky1'].clone().sub(R[n + 'Hand'])); if (rn.y > 0) rn.negate(); rn.normalize();
    // clavicle follows high or far reaches
    const cl = b[n + 'Shoulder'], S0 = this.bonePos(n + 'Arm'), tw = palm.clone().sub(S0), arm = this.d.arm;
    const up = clamp(tw.y / arm, 0, 1) * .38, fw = clamp(this.dir(tw).z / arm - .45, 0, .6) * .4;
    cl.quaternion.setFromEuler(new THREE.Euler(0, -k * fw, k * up)); cl.updateMatrixWorld(true);
    const S = this.bonePos(n + 'Arm'), a = R[n + 'Arm'].distanceTo(R[n + 'ForeArm']), c = R[n + 'ForeArm'].distanceTo(R[n + 'Hand']);
    let wrist = palm.clone().addScaledVector(f, -plen).addScaledVector(nn.clone().normalize(), -.022 * this.h.scale);
    let m = middle(S, wrist, a, c, pole);
    const lower = m.end.clone().sub(m.mid).normalize();
    // wrists only bend so far
    const ang = Math.acos(clamp(f.dot(lower), -1, 1)), F2 = f.clone();
    if (ang > 1.05) { F2.lerp(lower, (ang - 1.05) / ang).normalize(); wrist = palm.clone().addScaledVector(F2, -plen).addScaledVector(nn.clone().normalize(), -.022); m = middle(S, wrist, a, c, pole); lower.copy(m.end).sub(m.mid).normalize(); }
    const back = V(0, 0, -1), r1 = R[n + 'ForeArm'].clone().sub(R[n + 'Arm']), r2 = R[n + 'Hand'].clone().sub(R[n + 'ForeArm']);
    const q1 = aim(r1, back, m.mid.clone().sub(S), pole), q2 = aim(r2, back, lower, pole), qh = aim(rf, rn, F2, nn);
    // share wrist twist with the forearm and upper arm, or the skin wrings like a towel
    const rel = q2.clone().invert().multiply(qh), ax = r2.clone().normalize(), d = rel.x * ax.x + rel.y * ax.y + rel.z * ax.z, tw2 = angDiff(2 * Math.atan2(d, rel.w));
    q2.multiply(Q().setFromAxisAngle(ax, tw2 * .55)); q1.multiply(Q().setFromAxisAngle(r1.clone().normalize(), tw2 * .15));
    const pq = cl.getWorldQuaternion(Q());
    b[n + 'Arm'].quaternion.copy(pq.invert().multiply(q1)); b[n + 'ForeArm'].quaternion.copy(q1.clone().invert().multiply(q2)); b[n + 'Hand'].quaternion.copy(q2.clone().invert().multiply(qh));
    const axis = V().crossVectors(rf, rn).normalize();
    for (const [g, amt] of [['Index', .85], ['Middle', 1], ['Ring', 1.08], ['Pinky', 1.15], ['Thumb', .35]]) for (let i = 1; i <= 3; i++) {
      const o = b[n + 'Hand' + g + i]; if (!o) continue;
      o.quaternion.setFromAxisAngle(axis, curl * amt * [1, 1.15, .8][i - 1]);
      // the scan's fingers are spread wide; bring them together
      if (i === 1 && g !== 'Thumb') {
        const fd = R[n + 'Hand' + g + 2].clone().sub(R[n + 'Hand' + g + 1]), ang = Math.atan2(V().crossVectors(fd, rf).dot(rn), fd.dot(rf));
        o.quaternion.multiply(Q().setFromAxisAngle(rn, ang * .8));
      }
    }
    b[n + 'Shoulder'].updateMatrixWorld(true);
  }
}
