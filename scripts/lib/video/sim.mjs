import { clamp, ease, hash, hashString, lerp, makePen } from './draw.mjs';
import { NEUTRAL, CHANNELS, drawRig, rigHeight, bodyPoint, overBody } from './rig.mjs';
import { ACTOR_ACTS, PROP_ACTS, STAGE_ACTS, MOODS, STAGE } from './acts.mjs';
import { PROPS, propBox } from './props/index.mjs';
import { FX } from './fx.mjs';

// One scene, simulated frame by frame. Acts only say where they want a pose to go; springs carry
// it there. That is what makes the motion look animated instead of tweened: every pose overshoots
// a little and settles, landings jiggle, and two acts that follow each other blend by themselves.
//
// The simulation has to run in order (a spring has memory), so frames are produced one after the
// other and only the rasterising is parallel. It is deterministic: same storyboard, same video.

// frequency (Hz) and damping (1 = no overshoot) per pose channel
const SPRING = {
  dx: [5, 0.7], dy: [6, 0.8], rot: [3.3, 0.46], sy: [4.6, 0.36], sx: [4, 0.6], spin: [4, 0.8], face: [4.5, 0.75],
  lookX: [9, 0.8], lookY: [9, 0.8], lid: [13, 0.9], tilt: [8, 0.8], eye: [7, 0.45], mouth: [9, 0.6],
  aL: [7, 0.8], aR: [7, 0.8], aLx: [5, 0.55], aLy: [5, 0.55], aRx: [5, 0.55], aRy: [5, 0.55],
  fLx: [8, 0.8], fLy: [8, 0.8], fRx: [8, 0.8], fRy: [8, 0.8], shiver: [12, 1], melt: [2, 0.85], fade: [10, 1],
};
const SUB = 4; // physics steps per frame

class Actor {
  constructor(id, rig, init, defaults) {
    Object.assign(this, { id, rig, x: (init.x ?? 0.3) * STAGE.W, hidden: !!init.hidden, mood: init.mood ?? defaults.mood ?? 'neutral', z: init.z ?? 10, size: init.scale ?? 1 });
    this.rig = { ...rig, size: rig.size * this.size * STAGE.UNIT };
    this.seed = hashString(id) % 9973;
    this.gaze = !init.look ? { dir: 'camera' } : ['left', 'right', 'up', 'down', 'camera'].includes(init.look) ? { dir: init.look } : { ref: init.look };
    this.cur = { ...NEUTRAL }; this.vel = Object.fromEntries(CHANNELS.map((c) => [c, 0]));
    this.down = 0; this.flat = 0; this.melted = 0; this.holding = null; this.shape = null; this.vx = 0; this.lastX = this.x;
    this.nextBlink = 1 + hash(this.seed, 1) * 2.5;
  }
  get face() { return this.cur.face; }
  kick(ch, v) { this.vel[ch] += v; }
  // One thing at a time, and one pair of hands per thing: what was held goes down on the other side.
  hold(o) {
    if (this.holding === o) return;
    if (o.heldBy) o.heldBy.release();
    const old = this.release(), away = Math.sign(this.x - o.x) || 1;
    if (old) old.toss({ x: clamp(this.x + away * (old.w / 2 + 150), 0.04 * STAGE.W, 0.96 * STAGE.W), h: 0, T: 0.35, arc: 40, end: 'thud' });
    this.lift = { x: o.x, y: o.y, t0: o.world.t }; this.holding = o; o.heldBy = this; o.on = null; o.hidden = false;
  }
  release() { const o = this.holding; if (o) { o.heldBy = null; this.holding = null; } return o; }

  basePose(w) {
    const p = { ...NEUTRAL }, m = MOODS[this.mood] ?? {}, t = w.t + this.seed;
    for (const k of Object.keys(m)) if (k !== 'shape') p[k] = m[k];
    p.sy *= 1 + 0.013 * Math.sin(t * 2.3); p.rot += Math.sin(t * 0.9) * 0.8;
    const g = this.glance && w.t >= this.glance.from && w.t < this.glance.until ? this.glance : this.gaze;
    if (g.ref) {
      const q = w.where(g.ref);
      if (q) { const dx = q.x - this.x; p.lookX = clamp(dx / 350, -1, 1); p.face = clamp(dx / 420, -0.62, 0.62); p.lookY = clamp((rigHeight(this.rig) * 0.62 - (q.y + q.h / 2)) / 330, -1, 1); }
    } else { p.lookX = g.dir === 'left' ? -1 : g.dir === 'right' ? 1 : 0; p.face = p.lookX * 0.55; if (g.dir === 'up') p.lookY = -1; if (g.dir === 'down') p.lookY = 1; }
    if (w.t > this.nextBlink) { p.lid = 1; if (w.t > this.nextBlink + 0.09) this.nextBlink = w.t + 1.8 + hash(this.seed, Math.round(w.t * 30)) * 3.4; }
    if (this.holding) { const r = clamp((this.holding.w * 0.38) / this.rig.size, 55, 112); p.aL = p.aR = 1; p.aLx = -r; p.aRx = r; p.aLy = p.aRy = -238; p.sy *= 0.95; }
    if (this.down) { p.rot = this.down * 88; p.fLx = p.fRx = 0; p.fLx = -this.down * 104 + 36; p.fRx = -this.down * 112 - 36; p.fLy = -72; p.fRy = -96; p.lookX = 0; p.face = 0; p.lookY = 0; p.dy = 10; }
    if (this.flat) { p.sy = 0.17; p.sx = 1.12; p.fLx = -70; p.fRx = 70; p.lookX = p.face = 0; }
    if (this.melted) { p.melt = 1; p.lid = 0.5; p.lookX = p.face = 0; }
    return p;
  }

  settle(target, direct, dt) {
    // an arm meant to be in front of the body, not one that is only passing by on its way elsewhere
    this.cur.inL = overBody(target.aLx, target.aLy); this.cur.inR = overBody(target.aRx, target.aRy);
    const h = dt / SUB;
    for (const ch of CHANNELS) {
      if (direct.has(ch)) { this.vel[ch] = (target[ch] - this.cur[ch]) / dt * 0.4; this.cur[ch] = target[ch]; continue; }
      const [f, z] = SPRING[ch], w0 = f * Math.PI * 2;
      for (let i = 0; i < SUB; i++) {
        const acc = w0 * w0 * (target[ch] - this.cur[ch]) - 2 * z * w0 * this.vel[ch];
        this.vel[ch] += acc * h; this.cur[ch] += this.vel[ch] * h;
      }
    }
    this.cur.sy = clamp(this.cur.sy, 0.12, 1.6);
  }
}

class Prop {
  constructor(id, spec, world) {
    const def = PROPS[spec.is];
    const { is, x, y, hidden, scale, z, behind, front, rot, flip, ...params } = spec;
    // `on: "desk"` stands it on the desk; `on: 1` is a lamp's own switch
    const on = typeof params.on === 'string' ? params.on : null; if (on) delete params.on;
    Object.assign(this, { id, def, is, x: (x ?? 0.5) * STAGE.W, y: (y ?? 0) * STAGE.H, hidden: !!hidden, scale: (scale ?? 1) * STAGE.UNIT, rot: rot ?? 0, flip: !!flip });
    this.z = z ?? (behind ? -5 : front ? 20 : on ? 2 : 0);
    this.params = { ...def.params, ...params };
    this.seed = hashString(id) % 9973; this.world = world;
    this.sx = 1; this.sy = 1; this.alpha = 1; this.reveal = 1; this.wipe = 1; this.jx = 0; this.spin = 0; this.pivot = 0;
    this.sq = 0; this.sqv = 0; this.tweens = []; this.flight = null; this.heldBy = null; this.on = on;
    if (on && x === undefined) this.rel = 0; // no x of its own: the middle of what it stands on
  }
  get baseW() { return propBox(this.is, this.params).w; }
  get baseH() { return propBox(this.is, this.params).h; }
  get w() { return this.baseW * this.scale; }
  get h() { return this.baseH * this.scale; }
  kick(v) { this.sqv += v; }
  tween(knobs, T) {
    for (const [k, v] of Object.entries(knobs)) {
      const from = this.params[k];
      if (typeof v === 'number' && typeof from === 'number') this.tweens.push({ k, from, to: v, t0: this.world.t, T: Math.max(0.01, T) });
      else { this.params[k] = v; this.kick(-2); }
    }
  }
  // Out of somebody's hands and off what it stands on, to be moved some other way. settle() is the end
  // of that: back on the same thing if it is still over it, else down to the floor.
  loose() { const base = this.on ? this.world.props.get(this.on) : null; this.heldBy?.release(); this.on = null; this.stood = null; return base; }
  settle(base) {
    if (!base) return;
    if (!base.hidden && Math.abs(this.x - base.x) <= base.w / 2) { this.on = base.id; this.rel = this.x - base.x; } else this.toss({ x: this.x, h: 0, T: 0.3, arc: 0, end: 'thud' });
  }
  toss(f) { this.loose(); this.flight = { x0: this.x, h0: this.y, t0: this.world.t, spin: 0, ...f }; }
  step(dt) {
    const w = this.world;
    this.tweens = this.tweens.filter((q) => { const p = clamp((w.t - q.t0) / q.T); this.params[q.k] = lerp(q.from, q.to, ease.inOut(p)); return p < 1; });
    if (this.flight) {
      const f = this.flight, p = clamp((w.t - f.t0) / f.T);
      this.x = lerp(f.x0, f.x, p); this.y = lerp(f.h0, f.h, p) + 4 * f.arc * p * (1 - p); if (f.into) this.sx = this.sy = 1 - 0.6 * ease.in(p); this.spin = f.spin * p; // about its middle, or it would dig into the floor
      if (p >= 1) {
        this.flight = null; this.rot = 0; this.spin = 0; this.kick(-5);
        if (f.on) { this.on = f.on; this.rel = this.x - w.props.get(f.on).x; this.z = 2; }
        if (f.into) { this.hidden = true; this.sx = this.sy = 1; f.into.kick(5); w.sound({ trash: 'clank', mailbox: 'clank', cache: 'pop', cloud: 'poof' }[f.into.is] ?? 'thud', 0.7); return; }
        w.sound(f.end === 'crash' ? 'crash' : f.end === 'bonk' ? 'bonk' : 'thud', f.end === 'thud' ? 0.5 : 0.8);
        if (f.end === 'crash') { w.quake(12, 0.3); w.fx('dust', { x: this.x, y: 0, n: 9, w: this.w }); }
        if (f.hit) { const v = w.actors.get(f.hit); if (v) { v.kick('rot', Math.sign(f.x - f.x0) * 330); v.kick('sy', -5); v.mood = 'dizzy'; w.fx('stars', { x: v.x, y: rigHeight(v.rig) }); w.fx('impact', { x: v.x, y: 280 }); } this.flight = { x0: this.x, h0: this.y, t0: w.t, x: this.x + Math.sign(f.x - f.x0) * 190, h: 0, T: 0.45, arc: 70, spin: 360, end: 'thud' }; }
      }
    }
    const h = dt / SUB;
    for (let i = 0; i < SUB; i++) { this.sqv += (-820 * this.sq - 15 * this.sqv) * h; this.sq += this.sqv * h; }
  }
}

export class World {
  constructor(scene, { rigs, text, colors, defaults = {}, fps = 30, images, still }) {
    Object.assign(this, { scene, text, colors, fps, images, t: 0, frame: 0, sounds: [], fxs: [], quakes: [] });
    this.actors = new Map(Object.entries(scene.actors ?? {}).map(([id, init]) => [id, new Actor(id, rigs[id], init, defaults)]));
    this.still = still;
    if (still) for (const a of this.actors.values()) a.nextBlink = Infinity;
    this.props = new Map(); for (const [id, spec] of Object.entries(scene.props ?? {})) this.props.set(id, new Prop(id, spec, this));
    this.cam = { x: 960, y: 476, zoom: 1 }; this.camV = { x: 0, y: 0, zoom: 0 }; this.camTo = { zoom: 1, T: 0.5 };
    this.clips = scene.clips.map((c) => ({ ...c, m: {}, started: false, done: false }));
    if (scene.camera) { this.camTo = { zoom: scene.camera.to ?? 1.8, on: scene.camera.on, x: scene.camera.x, y: scene.camera.y, T: 0.5 }; this.cam = this.cameraGoal(); } // the scene opens already close up
  }
  sound(name, gain = 1) { this.sounds.push({ t: this.scene.t0 + this.t, name, gain }); }
  fx(type, data) { this.fxs.push({ type, t0: this.t, id: this.fxs.length + 1, life: FX[type].life, ...data }); }
  clearMarks() { for (const f of this.fxs) if (f.life > 100) f.life = this.t - f.t0 + 0.15; }
  quake(force, T) { this.quakes.push({ force, T, t0: this.t }); }
  camera(o) { this.camTo = o; }
  actor(id) { return this.actors.get(id); }
  prop(id) { return this.props.get(id); }
  // Where something is: x in px, y = height of its bottom above the ground, w/h its size.
  where(ref) {
    const a = this.actors.get(ref);
    if (a) return { x: a.x + a.cur.dx, y: Math.max(0, -a.cur.dy), w: 206 * a.rig.size * (a.flat ? 2.9 : a.melted ? 2.6 : 1), h: rigHeight(a.rig) * (a.flat ? 0.35 : a.melted ? 0.3 : a.down ? 0.6 : 1), actor: a };
    const o = this.props.get(ref);
    return o ? { x: o.x, y: o.y, w: o.w, h: o.h, prop: o } : null;
  }

  // What there is to cover on the stage, as boxes in picture coordinates.
  bodies() {
    const box = (id, q, k) => ({ id, x: q.x, y: STAGE.GROUND - q.y - q.h / 2, w: q.w * k, h: q.h });
    return [...[...this.actors.values()].filter((a) => !a.hidden).map((a) => ({ ...box(a.id, this.where(a.id), a.down ? 2.6 : 0.84), actor: a })),
      ...[...this.props.values()].filter((o) => !o.hidden && o.z >= 0 && o.alpha > 0.5 && !['custom', 'text', 'image', 'spotlight'].includes(o.is)).map((o) => ({ ...box(o.id, o, 0.92), prop: o }))];
  }

  // Everything that stands on something, lowest first: [thing, what it stands on].
  stacks() {
    const base = (o) => (o.on && !o.heldBy ? this.props.get(o.on) : undefined), depth = (o, n = 0) => (base(o) && n < 9 ? depth(base(o), n + 1) : n);
    return [...this.props.values()].filter(base).map((o) => [o, base(o), depth(o)]).sort((a, b) => a[2] - b[2]);
  }
  // Before the acts run: things stand where they stand, or come down if what they stood on is gone.
  stand() {
    for (const [o, base] of this.stacks()) {
      if (o.stood && (base.hidden || (base.pivot && Math.abs(base.rot) > 25))) { if (o.hidden) { o.loose(); o.y = 0; } else o.toss({ x: o.x, h: 0, T: 0.35, arc: 30, end: 'thud' }); continue; }
      if (base.hidden) continue; // it has not come yet
      o.rel ??= o.x - base.x; o.x = base.x + o.rel; o.y = base.y + base.h; o.stood = [o.x, o.y];
    }
  }
  // After them: what moved takes its load along in the same frame, on top of what the load did itself.
  carryAlong() {
    for (const [o, base] of this.stacks()) {
      if (base.hidden) continue;
      o.rel ??= o.x - base.x; const at = [base.x + o.rel, base.y + base.h], was = o.stood ?? [o.x, o.y];
      o.x += at[0] - was[0]; o.y += at[1] - was[1]; o.stood = at;
    }
  }

  step() {
    const dt = 1 / this.fps;
    this.t = this.frame / this.fps;
    for (const a of this.actors.values()) if (a.holding?.hidden) a.release();
    this.stand();
    const direct = new Map(), poses = new Map();
    for (const a of this.actors.values()) { poses.set(a.id, a.basePose(this)); direct.set(a.id, new Set()); }
    for (const c of this.clips) {
      if (c.done || this.t < c.t0 - 1e-6) continue;
      const t = this.t - c.t0, last = t + dt >= c.T, act = c.table[c.act];
      const k = { c: c.c, p: clamp(t / c.T), t, T: c.T, m: c.m, w: this, first: !c.started, last };
      if (last) k.p = 1;
      if (!c.started) this.notice(c);
      c.started = true;
      if (c.table === ACTOR_ACTS) { k.a = this.actors.get(c.who); k.pose = poses.get(c.who); const d = direct.get(c.who); k.direct = (...ch) => ch.forEach((x) => d.add(x)); } else if (c.table === PROP_ACTS) k.o = this.props.get(c.who);
      act.run(k);
      if (last) c.done = true;
    }
    for (const a of this.actors.values()) {
      const p = poses.get(a.id);
      // the body trails behind a change of speed, like anything soft would
      const vx = (a.x - a.lastX) / dt; a.lastX = a.x;
      a.vel.rot -= clamp((vx - a.vx) * 0.02, -26, 26); a.vx = vx;
      if (a.rig.legs === 'none') p.dy += -16 + Math.sin(this.t * 2.6 + a.seed) * 8;
      a.settle(p, direct.get(a.id), dt);
    }
    for (const o of this.props.values()) o.step(dt);
    for (const a of this.actors.values()) if (a.holding) { const [hx, hy] = bodyPoint(a.rig, a.cur, 0, -236); const o = a.holding, u = a.lift.t0 > 0 ? ease.out(clamp((this.t - a.lift.t0 + dt) / 0.17)) : 1; o.x = lerp(a.lift.x, a.x + hx, u); o.y = lerp(a.lift.y, -hy - 2, u); o.rot = a.cur.rot * 0.7 * u; } // up in a few frames, not in one
    this.carryAlong();
    this.stepCamera(dt);
    this.fxs = this.fxs.filter((f) => this.t - f.t0 < f.life);
    this.frame++;
  }

  // Whoever is just standing there looks up when something moves, then back at us. It costs the
  // storyboard nothing and is most of what makes an idle character look alive.
  notice(c) {
    const loud = c.table === PROP_ACTS ? c.act !== 'wait' && !(c.act === 'set' && c.T > 1.5) : c.table === ACTOR_ACTS && ['enter', 'appear', 'say', 'run', 'jump', 'panic', 'faint', 'trip', 'rage', 'zap', 'exit'].includes(c.act);
    if (!loud) return;
    for (const a of this.actors.values()) if (a.id !== c.who && a.gaze.dir === 'camera') a.glance = { ref: c.who, from: this.t + 0.12, until: this.t + Math.min(1.1, 0.5 + c.T) };
  }

  cameraGoal() {
    const to = this.camTo, z = to.zoom ?? 1;
    let x = 960, y = 476;
    if (z !== 1) {
      let q = to.on ? this.where(to.on) : null;
      // somebody who walks off is not followed into the white: back to the whole stage. Somebody who disappears on it leaves the camera staring at the spot.
      if (q && (q.x <= 0 || q.x >= STAGE.W)) return { x, y, zoom: 1 };
      if (q && !(q.actor ?? q.prop).hidden) this.seen = { to, q }; else if (q && this.seen?.to === to) q = this.seen.q;
      x = q ? q.x : (to.x ?? 0.5) * STAGE.W; y = q ? STAGE.GROUND - (q.y + q.h * (q.actor ? 0.62 : 0.5)) : to.y !== undefined ? STAGE.GROUND - to.y * STAGE.H : 476;
    }
    return { x, y, zoom: z };
  }

  stepCamera(dt) {
    const goal = this.cameraGoal(), w0 = 4.2 / Math.max(0.12, this.camTo.T ?? 0.6);
    for (const ch of ['x', 'y', 'zoom']) for (let i = 0; i < SUB; i++) { const h = dt / SUB; this.camV[ch] += (w0 * w0 * (goal[ch] - this.cam[ch]) - 1.75 * w0 * this.camV[ch]) * h; this.cam[ch] += this.camV[ch] * h; }
  }

  // The picture inside the panel, without frame or captions.
  draw(avoid, paper = '#ffffff') {
    const { t, colors, text } = this, boil = Math.floor(t * 7);
    const items = [];
    for (const o of this.props.values()) if (!o.hidden && !o.heldBy) items.push([o.z, () => this.drawProp(o, boil)]);
    for (const a of this.actors.values()) {
      if (a.hidden) continue;
      items.push([a.behindUntil > this.t ? -1 : a.z, () => {
        const shape = a.shape ?? MOODS[a.mood]?.shape ?? 'dot';
        const opt = { boil, seed: a.seed, eyeShape: shape, t, pen: makePen({ seed: a.seed, boil }) };
        const place = (s) => `<g transform="translate(${a.x.toFixed(1)} ${STAGE.GROUND})">${s}</g>`;
        return a.holding && !a.holding.hidden ? place(drawRig(a.rig, a.cur, { ...opt, front: 'back' })) + this.drawProp(a.holding, boil) + place(drawRig(a.rig, a.cur, { ...opt, front: 'front' })) : place(drawRig(a.rig, a.cur, opt));
      }]);
    }
    items.sort((p, q) => p[0] - q[0]);
    const ctx = { colors, text, boil, world: this, placed: [], paper };
    if (avoid) { const z = this.cam.zoom; ctx.placed.push({ x: this.cam.x + (avoid.x + avoid.w / 2 - 960) / z, y: this.cam.y + (avoid.y + avoid.h / 2 - 476) / z, w: avoid.w / z, h: avoid.h / z }); }
    let under = '', over = '', screen = '';
    for (const f of this.fxs) { const s = FX[f.type].draw(f, t - f.t0, { ...ctx, pen: makePen({ seed: f.id * 17 + 3, boil }) }); if (FX[f.type].layer === 'under') under += s; else if (FX[f.type].layer === 'screen') screen += s; else over += s; }
    this.lettering = ctx.placed.filter((r) => r.text); // where labels ended up, for the notes under a contact sheet
    let qx = 0, qy = 0;
    for (const q of this.quakes) { const age = t - q.t0; if (age < q.T) { const k = q.force * (1 - age / q.T); qx += (hash(boil, Math.round(t * 60), 1) - 0.5) * 2 * k; qy += (hash(boil, Math.round(t * 60), 2) - 0.5) * 2 * k; } }
    const c = this.cam;
    const ground = makePen({ seed: 77, boil: Math.floor(t * 3), width: 4 }).line(-400, STAGE.GROUND + 3, 2320, STAGE.GROUND + 3);
    const cam = `translate(${(960 + qx).toFixed(1)} ${(476 + qy).toFixed(1)}) scale(${c.zoom.toFixed(4)}) translate(${(-c.x).toFixed(1)} ${(-c.y).toFixed(1)})`;
    return { stage: `<g transform="${cam}">${ground}${under}${items.map((i) => i[1]()).join('')}${over}</g>`, screen };
  }

  drawProp(o, boil) {
    if (o.sx < 0.02 || o.alpha < 0.02) return '';
    const pen = makePen({ seed: o.seed, boil });
    const inner = o.def.draw({ pen, text: this.text, colors: this.colors, p: o.params, t: this.t, w: o.baseW, h: o.baseH, image: this.images?.get(o.params.src) });
    const sq = clamp(o.sq, -0.5, 0.5), sx = o.scale * o.sx * (1 - sq * 0.6), sy = o.scale * o.sy * (1 + sq);
    const pivot = o.pivot ? o.pivot * o.w / 2 : 0;
    let tf = `translate(${(o.x + o.jx + pivot).toFixed(1)} ${(STAGE.GROUND - o.y).toFixed(1)})`;
    if (o.rot) tf += ` rotate(${o.rot.toFixed(2)})`;
    if (o.spin) tf += ` rotate(${o.spin.toFixed(1)} ${(-pivot).toFixed(1)} ${(-o.h / 2).toFixed(1)})`;
    if (pivot) tf += ` translate(${(-pivot).toFixed(1)} 0)`;
    tf += ` scale(${((o.flip ? -1 : 1) * sx).toFixed(3)} ${sy.toFixed(3)})`;
    let clip = '', cid = '';
    if (o.reveal < 1 || o.wipe < 1) {
      cid = `c${o.seed}`;
      // `rise` comes out of the floor: the drawing slides up behind a clip at ground level
      const W = o.baseW * 1.5, H = o.baseH * 1.5;
      clip = `<clipPath id="${cid}"><rect x="${-W / 2}" y="${-H}" width="${(W * o.wipe).toFixed(1)}" height="${H + 6}"/></clipPath>`;
      if (o.reveal < 1) return `<g transform="${tf}">${clip}<g clip-path="url(#${cid})"><g transform="translate(0 ${(o.baseH * 1.1 * (1 - o.reveal)).toFixed(1)})">${inner}</g></g></g>`;
    }
    return `<g transform="${tf}"${o.alpha < 1 ? ` opacity="${o.alpha.toFixed(2)}"` : ''}>${clip}${cid ? `<g clip-path="url(#${cid})">${inner}</g>` : inner}</g>`;
  }
}
