import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { TrackPath, UP, frameOf, rightOf } from './path';
import type { TrackSpec } from './tracks';
import type { Look, Phys } from '../core/types';
import { makeRng, shuffle, type Rng } from '../core/rng';

export const R = 0.3;   // marble radius
export const FT = 0.5;  // floor thickness (visual)
export const WT = 0.16; // wall thickness
export const WH = 0.75; // wall height
export const DT = 1 / 120;
const GRAVITY = 32, MAXV = 21, MAX_UP = 3.5, BOOST = 34, BUMP_KICK = 3.2;
export const MAX_RACE_SECONDS = 240;
const GATE_S = 1.7;

/** Everything a marble needs to race: identity, look and exact physics. */
export interface RacerDef extends Look { id: string; nickname: string; isPlayer: boolean; phys: Phys }
export interface Racer extends RacerDef {
  i: number; body: RAPIER.RigidBody;
  idx: number; s: number; fin: boolean; place: number; time: number; still: number;
  /** Furthest point reached and when, for the no-progress safety net. */
  best: number; bestAt: number;
  leadTime: number; midRank: number; topSpeed: number;
}
/** What a finished race reports, one entry per marble in finishing order. */
export interface RaceEntry { m: string; p: number; t: number; lead: number; mid: number; top: number }
type Frame = ReturnType<typeof frameOf>;

/** Things the renderer needs to draw. Moving ones carry their physics body. */
export type Prop =
  | { kind: 'peg'; pos: Vector3; r: number; h: number }
  | { kind: 'bumper'; pos: Vector3; r: number; h: number; flash: number }
  | { kind: 'prism'; verts: Vector3[]; color: string }
  | { kind: 'divider'; pos: Vector3; quat: Quaternion; size: Vector3 }
  | { kind: 'spinner'; body: RAPIER.RigidBody; rad: number }
  | { kind: 'bar'; body: RAPIER.RigidBody; half: Vector3; style: 'gate' | 'slider' | 'start' }
  | { kind: 'boost'; s: number; len: number; l: number; w: number }
  | { kind: 'hammer'; body: RAPIER.RigidBody; len: number; w: number; head: Vector3[]; frame: { pivot: Vector3; quat: Quaternion; span: number } }
  | { kind: 'maze'; body: RAPIER.RigidBody; rad: number; walls: { x: number; z: number; yaw: number; len: number }[] };
type BumperProp = Extract<Prop, { kind: 'bumper' }>;

type Pose = { p: Vector3; q: Quaternion };
type Events = { finish: (r: Racer) => void; count: (label: string) => void; bump: (p: Prop) => void; done: () => void };

const qOf = (f: Frame) => new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(f.X, f.Y, f.Z));
const { Min, Max } = RAPIER.CoefficientCombineRule;

/** One race: the Rapier world, the track, the marbles and the rules. No rendering in here. */
export class Sim {
  readonly world: RAPIER.World;
  readonly track: TrackPath;
  readonly props: Prop[] = [];
  readonly racers: Racer[] = [];
  readonly end: number;
  readonly slotStart: number;
  state: 'ready' | 'countdown' | 'racing' | 'done' = 'ready';
  t = 0; raceT = 0;
  order: Racer[] = [];
  ranking: Racer[] = [];
  readonly stats = { respawns: 0, unjams: 0, unsticks: 0 };
  leadChanges = 0;
  private lastLeader: Racer | null = null;
  private midTaken = false;

  private cd = 0;
  private acc = 0;
  private gateOpenAt = -1;
  private kins: { body: RAPIER.RigidBody; pose: (t: number) => Pose }[] = [];
  private boosts: { s0: number; s1: number; l0: number; l1: number }[] = [];
  private bumpers = new Map<number, BumperProp>();
  private racerByCollider = new Map<number, Racer>();
  private eq = new RAPIER.EventQueue(true);
  private rng: Rng;
  private listeners: { [K in keyof Events]: Events[K][] } = { finish: [], count: [], bump: [], done: [] };

  constructor(readonly spec: TrackSpec, defs: RacerDef[], readonly seed: number) {
    this.rng = makeRng(seed);
    const T = this.track = new TrackPath(spec.sections, spec.startWidth);
    this.end = T.length;
    this.slotStart = T.mark('slot');
    const world = this.world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
    world.timestep = DT;
    this.buildTrack();
    for (const o of spec.obstacles) this.buildObstacle(o);
    this.buildStartGate();
    this.placeRacers(defs);
  }

  on<K extends keyof Events>(k: K, fn: Events[K]) { this.listeners[k].push(fn); }
  private emit<K extends keyof Events>(k: K, ...a: Parameters<Events[K]>) { for (const fn of this.listeners[k]) (fn as (...x: unknown[]) => void)(...a); }

  // ---------- construction ----------
  private fixed!: RAPIER.RigidBody;
  private wall(c: Vector3, f: Frame, hx: number, hy: number, hz: number) {
    const q = qOf(f);
    return this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(c.x, c.y, c.z).setRotation(q)
      .setFriction(0).setFrictionCombineRule(Min).setRestitution(0.55), this.fixed);
  }

  private buildTrack() {
    const { world, track } = this, S = track.samples;
    this.fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    // floor: one smooth triangle mesh so marbles roll cleanly through curves
    const v: number[] = [], ix: number[] = [];
    const P = (k: number) => new Vector3(v[k * 3], v[k * 3 + 1], v[k * 3 + 2]);
    const tri = (a: number, b: number, c: number) => {
      const n = P(b).sub(P(a)).cross(P(c).sub(P(a)));
      if (n.y >= 0) ix.push(a, b, c); else ix.push(a, c, b);
    };
    S.forEach((q, i) => {
      const r = rightOf(q.h), hw = q.w / 2 + WT;
      for (const sg of [-1, 1]) { const p = q.p.clone().addScaledVector(r, sg * hw); v.push(p.x, p.y, p.z); }
      if (i) { const a = (i - 1) * 2; tri(a, a + 1, a + 2); tri(a + 1, a + 3, a + 2); }
    });
    world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(v), new Uint32Array(ix), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
      .setFriction(0.5).setRestitution(0.1).setRestitutionCombineRule(Min), this.fixed);
    // walls
    for (let i = 1; i < S.length; i++) {
      const a = S[i - 1], b = S[i];
      for (const sg of [-1, 1]) {
        const E0 = a.p.clone().addScaledVector(rightOf(a.h), sg * (a.w / 2 + WT / 2));
        const E1 = b.p.clone().addScaledVector(rightOf(b.h), sg * (b.w / 2 + WT / 2));
        const d = E1.clone().sub(E0), f = frameOf(d);
        this.wall(E0.clone().add(E1).multiplyScalar(0.5).addScaledVector(f.Y, (WH - FT) / 2), f, WT / 2, (WH + FT) / 2, d.length() / 2 + 0.04);
      }
    }
    // end caps
    for (const [s, dir] of [[0, -1], [this.end, 1]] as const) {
      const P0 = track.at(s), f = frameOf(P0.fwd);
      this.wall(P0.p.clone().addScaledVector(f.Z, dir * WT / 2).addScaledVector(f.Y, (WH - FT) / 2), f, P0.w / 2 + WT, (WH + FT) / 2, WT / 2);
    }
  }

  private kinematic(pose: (t: number) => Pose) {
    const p0 = pose(0);
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p0.p.x, p0.p.y, p0.p.z).setRotation(p0.q));
    this.kins.push({ body, pose });
    return body;
  }
  private barCollider(body: RAPIER.RigidBody, h: Vector3) {
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setFriction(0).setFrictionCombineRule(Min).setRestitution(0.55), body);
  }

  private prism(base: Vector3[], ext: Vector3, color: string, rampLike = false) {
    const verts = [...base, ...base.map(p => p.clone().add(ext))];
    const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(verts.flatMap(p => [p.x, p.y, p.z])));
    if (!desc) return;
    if (rampLike) desc.setFriction(0.5).setRestitution(0.1).setRestitutionCombineRule(Min);
    else desc.setFriction(0).setFrictionCombineRule(Min).setRestitution(0.55);
    this.world.createCollider(desc, this.fixed);
    this.props.push({ kind: 'prism', verts, color });
  }

  private buildObstacle(o: TrackSpec['obstacles'][number]) {
    const T = this.track, world = this.world;
    const m = T.mark(o.m);
    switch (o.t) {
      case 'peg': {
        const r = 0.12, h = 0.7, pos = T.point(m + o.at, o.l, h / 2 - 0.12);
        world.createCollider(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(pos.x, pos.y, pos.z).setFriction(0).setFrictionCombineRule(Min).setRestitution(0.5), this.fixed);
        this.props.push({ kind: 'peg', pos, r, h });
        break;
      }
      case 'bumper': {
        const r = 0.36, h = 0.6, pos = T.point(m + o.at, o.l, h / 2 - 0.12);
        const col = world.createCollider(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(pos.x, pos.y, pos.z)
          .setFriction(0).setFrictionCombineRule(Min).setRestitution(1).setRestitutionCombineRule(Max)
          .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), this.fixed);
        const prop: BumperProp = { kind: 'bumper', pos, r, h, flash: 0 };
        this.bumpers.set(col.handle, prop); this.props.push(prop);
        break;
      }
      case 'spinner': {
        const P0 = T.at(m + o.at), f = frameOf(P0.fwd), c = P0.p.clone().addScaledVector(P0.right, o.l).addScaledVector(f.Y, 0.25);
        const base = qOf(f), spin = new Quaternion(), axis = new Vector3(0, 1, 0);
        const body = this.kinematic(t => ({ p: c, q: base.clone().multiply(spin.setFromAxisAngle(axis, o.phase + o.speed * t)) }));
        for (const h of [new Vector3(o.rad, 0.2, 0.07), new Vector3(0.07, 0.2, o.rad)])
          world.createCollider(RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setFriction(0).setFrictionCombineRule(Min).setRestitution(0.8), body);
        this.props.push({ kind: 'spinner', body, rad: o.rad });
        break;
      }
      case 'wallWedge': {
        const s = m + o.at, hw = T.at(s + 0.7).w / 2, sd = o.side;
        this.prism([T.point(s, sd * (hw + 0.05), -0.1), T.point(s + 1.5, sd * (hw + 0.05), -0.1), T.point(s + 1, sd * (hw - 0.85), -0.1)], UP.clone().multiplyScalar(0.55), '#ffd23f');
        break;
      }
      case 'wedge':
        this.prism(o.pts.map(([a, l]) => T.point(m + a, l, -0.1)), UP.clone().multiplyScalar(0.55), o.color);
        break;
      case 'ramp': {
        const s = m + o.at, P0 = T.at(s + 0.7), hw = P0.w / 2 - 0.02;
        this.prism([T.point(s, -hw, -0.03), T.point(s + 1.4, -hw, 0.3), T.point(s + 1.4, -hw, -0.3)], P0.right.clone().multiplyScalar(2 * hw), '#ffd23f', true);
        break;
      }
      case 'gate': {
        // rises out of the floor, holds the pack, then drops and releases everyone together
        const P0 = T.at(m + o.at), f = frameOf(P0.fwd), q = qOf(f), half = new Vector3(P0.w / 2 - 0.02, 0.2, 0.09), up = o.period * 0.44;
        const off = (t: number) => {
          const p = (t + o.phase) % o.period;
          return p < up ? 0.22 : p < up + 0.25 ? 0.22 - 0.46 * (p - up) / 0.25 : p < o.period - 0.25 ? -0.24 : -0.24 + 0.46 * (p - o.period + 0.25) / 0.25;
        };
        const body = this.kinematic(t => ({ p: P0.p.clone().addScaledVector(f.Y, off(t)), q }));
        this.barCollider(body, half); this.props.push({ kind: 'bar', body, half, style: 'gate' });
        break;
      }
      case 'slider': {
        const P0 = T.at(m + o.at), f = frameOf(P0.fwd), q = qOf(f), half = new Vector3(0.55, 0.22, 0.25);
        const body = this.kinematic(t => ({ p: P0.p.clone().addScaledVector(f.Y, 0.2).addScaledVector(P0.right, o.amp * Math.sin(t * Math.PI * 2 / o.period + o.phase)), q }));
        this.barCollider(body, half); this.props.push({ kind: 'bar', body, half, style: 'slider' });
        break;
      }
      case 'boost':
        this.boosts.push({ s0: m + o.at, s1: m + o.at + o.len, l0: o.l - o.w / 2 - R * 0.5, l1: o.l + o.w / 2 + R * 0.5 });
        this.props.push({ kind: 'boost', s: m + o.at, len: o.len, l: o.l, w: o.w });
        break;
      case 'hammer': {
        // pivot sits high above the track; the arm swings in the plane of the track (about its side axis)
        const P0 = T.at(m + o.at), f = frameOf(P0.fwd), base = qOf(f), headH = 0.25;
        const pivot = P0.p.clone().addScaledVector(P0.right, o.l).addScaledVector(f.Y, o.len + headH + 0.06);
        const sideAxis = new Vector3(1, 0, 0), swing = new Quaternion();
        const body = this.kinematic(t => ({ p: pivot, q: base.clone().multiply(swing.setFromAxisAngle(sideAxis, o.amp * Math.sin(t * Math.PI * 2 / o.period + o.phase))) }));
        // wedge head: a diamond in profile, sharp edges pointing up and down the track
        const hw = o.w / 2, head = [[0, -o.len + headH], [0.45, -o.len], [0, -o.len - headH], [-0.45, -o.len]].flatMap(([z, y]) => [new Vector3(-hw, y, z), new Vector3(hw, y, z)]);
        const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(head.flatMap(v => [v.x, v.y, v.z])));
        if (hull) world.createCollider(hull.setFriction(0).setFrictionCombineRule(Min).setRestitution(0.45), body);
        world.createCollider(RAPIER.ColliderDesc.cuboid(0.05, o.len / 2 - headH / 2, 0.05).setTranslation(0, -o.len / 2 + headH / 2, 0).setFriction(0).setFrictionCombineRule(Min).setRestitution(0.5), body);
        this.props.push({ kind: 'hammer', body, len: o.len, w: o.w, head, frame: { pivot, quat: base, span: P0.w / 2 + WT } });
        break;
      }
      case 'maze': {
        // a turntable that fills the track; walls ride on it and carve the disc into rotating chambers
        const P0 = T.at(m + o.at), f = frameOf(P0.fwd), base = qOf(f), up = new Vector3(0, 1, 0), spin = new Quaternion();
        const c = P0.p.clone().addScaledVector(f.Y, -0.04);
        const body = this.kinematic(t => ({ p: c, q: base.clone().multiply(spin.setFromAxisAngle(up, o.phase + o.speed * t)) }));
        world.createCollider(RAPIER.ColliderDesc.cylinder(0.05, o.rad).setFriction(0.7).setRestitution(0.1).setRestitutionCombineRule(Min), body);
        const walls: { x: number; z: number; yaw: number; len: number }[] = [];
        const ring = (r: number, gaps: number, gapW: number, off: number) => {
          const seg = (Math.PI * 2) / gaps;
          for (let g = 0; g < gaps; g++) {
            const a0 = off + g * seg + gapW / 2, a1 = off + (g + 1) * seg - gapW / 2, n = Math.max(2, Math.ceil((a1 - a0) * r / 0.55));
            for (let k = 0; k < n; k++) {
              const a = a0 + (k + 0.5) * (a1 - a0) / n, len = 2 * r * Math.sin((a1 - a0) / n / 2) + 0.04;
              walls.push({ x: r * Math.cos(a), z: r * Math.sin(a), yaw: -a + Math.PI / 2, len });
            }
          }
        };
        const spoke = (r0: number, r1: number, a: number) => walls.push({ x: (r0 + r1) / 2 * Math.cos(a), z: (r0 + r1) / 2 * Math.sin(a), yaw: -a, len: r1 - r0 });
        const R3 = o.rad - 0.2, R2 = R3 - 1.05, R1 = R2 - 1.0;
        ring(R3, 4, 0.8, 0); ring(R2, 3, 0.9, 0.6); ring(R1, 2, 1.0, 1.3);
        for (let k = 0; k < 4; k++) spoke(R2 + 0.08, R3 - 0.08, Math.PI / 4 + k * Math.PI / 2);
        for (let k = 0; k < 3; k++) spoke(R1 + 0.08, R2 - 0.08, 0.2 + k * Math.PI * 2 / 3);
        for (const w of walls) {
          const q = new Quaternion().setFromAxisAngle(up, w.yaw);
          world.createCollider(RAPIER.ColliderDesc.cuboid(w.len / 2, 0.24, 0.06).setTranslation(w.x, 0.05 + 0.24, w.z).setRotation(q)
            .setFriction(0).setFrictionCombineRule(Min).setRestitution(0.4), body);
        }
        world.createCollider(RAPIER.ColliderDesc.cylinder(0.25, 0.35).setTranslation(0, 0.3, 0).setFriction(0).setFrictionCombineRule(Min).setRestitution(0.6), body);
        this.props.push({ kind: 'maze', body, rad: o.rad, walls });
        // fill the four corners between the round disc and the straight walls so nothing can wedge there
        const hw = P0.w / 2 + 0.02, at = (u: number, v: number) => c.clone().addScaledVector(f.Z, u).addScaledVector(f.X, v).addScaledVector(f.Y, 0.04 - 0.1);
        // the last slice of each corner becomes a long diagonal guide, so nothing faces straight into the flow
        const rr = o.rad + 0.03, angs = [0, 18, 36, 54, 72].map(d => d * Math.PI / 180), far = rr + 2.5;
        for (const su of [-1, 1]) for (const sv of [-1, 1]) for (let k = 0; k < angs.length - 1; k++) {
          const p0 = [su * rr * Math.sin(angs[k]), sv * rr * Math.cos(angs[k])], p1 = [su * rr * Math.sin(angs[k + 1]), sv * rr * Math.cos(angs[k + 1])];
          const up = f.Y.clone().multiplyScalar(0.62), A = at(p0[0], p0[1]), B = at(p1[0], p1[1]), Aw = at(p0[0], sv * hw);
          const Bw = k === angs.length - 2 ? at(su * far, sv * hw) : at(p1[0], sv * hw);
          this.prism([A, B, Bw], up, '#8a6a1a');
          if (Aw.distanceTo(A) > 0.02) this.prism([A, Bw, Aw], up, '#8a6a1a');
        }
        break;
      }
      case 'divider': {
        const A = T.at(m + o.from).p, B = T.at(m + o.to).p, d = B.clone().sub(A), f = frameOf(d);
        const c = A.clone().add(B).multiplyScalar(0.5).addScaledVector(f.Y, WH / 2 - 0.05);
        this.wall(c, f, WT / 2, WH / 2 + 0.05, d.length() / 2);
        this.props.push({ kind: 'divider', pos: c, quat: qOf(f), size: new Vector3(WT, WH + 0.1, d.length()) });
        break;
      }
    }
  }

  private buildStartGate() {
    const P0 = this.track.at(GATE_S), f = frameOf(P0.fwd), q = qOf(f), half = new Vector3(P0.w / 2, 0.45, 0.07);
    const c = P0.p.clone().addScaledVector(f.Y, 0.35);
    const body = this.kinematic(t => {
      const open = this.gateOpenAt < 0 ? 0 : Math.min(1, (t - this.gateOpenAt) * 3);
      return { p: c.clone().addScaledVector(f.Y, -0.95 * open), q };
    });
    this.barCollider(body, half);
    this.props.push({ kind: 'bar', body, half, style: 'start' });
  }

  private placeRacers(defs: RacerDef[]) {
    const lanes = shuffle([-1.6, -0.8, 0, 0.8, 1.6], this.rng);
    defs.forEach((d, i) => {
      const p = this.track.point(0.9 + this.rng() * 0.2, lanes[i], R + 0.02);
      const q = new Quaternion().setFromEuler(new Euler(this.rng() * 6, this.rng() * 6, this.rng() * 6));
      const ph = d.phys;
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q)
        .setCcdEnabled(true).setLinearDamping(ph.linDamp).setAngularDamping(ph.angDamp));
      const desc = RAPIER.ColliderDesc.ball(R).setFriction(ph.friction).setRestitution(ph.restitution);
      if ('density' in ph) desc.setDensity(ph.density);
      else desc.setMassProperties(ph.mass, { x: 0, y: 0, z: 0 }, { x: ph.inertia, y: ph.inertia, z: ph.inertia }, { x: 0, y: 0, z: 0, w: 1 });
      const col = this.world.createCollider(desc, body);
      const r: Racer = { ...d, i, body, idx: 2, s: 0.9, fin: false, place: 0, time: 0, still: 0, best: 0.9, bestAt: 0, leadTime: 0, midRank: 0, topSpeed: 0 };
      this.racers.push(r); this.racerByCollider.set(col.handle, r);
    });
    this.ranking = [...this.racers];
  }

  // ---------- running ----------
  start() {
    if (this.state !== 'ready') return;
    this.state = 'countdown'; this.cd = 3; this.emit('count', '3');
  }

  /** Advance by real time; physics always moves in fixed 1/120 s steps. */
  update(frameDt: number) {
    // Nothing moves until Start: a race must play out the same no matter how long you wait.
    if (this.state === 'ready') { this.acc = 0; return; }
    this.acc += Math.min(frameDt, 0.1);
    let n = 0;
    while (this.acc >= DT && n < 12) { this.step(); this.acc -= DT; n++; }
    if (n === 12) this.acc = 0;
  }

  /**
   * Shared-clock mode: run the race forward until `seconds` have passed since Start (countdown
   * included). A phone that opens the race late calls this with the time elapsed on the server's
   * clock and lands on exactly the same frame as everyone else. Returns the number of steps run.
   */
  advanceTo(seconds: number, maxSteps = Infinity): number {
    let n = 0;
    while (this.state !== 'ready' && this.state !== 'done' && this.t + DT / 2 < seconds && n < maxSteps) { this.step(); n++; }
    return n;
  }

  /** Run instantly (used by tests and future replays). */
  fastForward(seconds: number) {
    if (this.state === 'ready') return;
    for (let t = 0; t < seconds && this.state !== 'done'; t += DT) this.step();
  }

  step() {
    const t1 = this.t + DT;
    if (this.state === 'countdown') {
      const before = Math.ceil(this.cd);
      this.cd -= DT;
      if (this.cd <= 0) {
        this.state = 'racing'; this.gateOpenAt = t1; this.emit('count', 'GO');
        for (const r of this.racers) { const v = r.body.linvel(); r.body.setLinvel({ x: v.x + (this.rng() - 0.5) * 0.3, y: v.y, z: v.z }, true); }
      } else if (Math.ceil(this.cd) !== before) this.emit('count', String(Math.ceil(this.cd)));
    }
    for (const k of this.kins) { const { p, q } = k.pose(t1); k.body.setNextKinematicTranslation(p); k.body.setNextKinematicRotation(q); }
    this.world.step(this.eq);
    this.t = t1;
    this.eq.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const b = this.bumpers.get(h1) ?? this.bumpers.get(h2), r = this.racerByCollider.get(h1) ?? this.racerByCollider.get(h2);
      if (!b || !r) return;
      const p = r.body.translation(), v = r.body.linvel(), dx = p.x - b.pos.x, dz = p.z - b.pos.z, n = Math.hypot(dx, dz) || 1;
      r.body.setLinvel({ x: v.x + dx / n * BUMP_KICK, y: v.y, z: v.z + dz / n * BUMP_KICK }, true);
      b.flash = 1; this.emit('bump', b);
    });
    const racing = this.state === 'racing';
    if (racing) this.raceT += DT;
    for (const r of this.racers) this.racerStep(r, racing);
    this.ranking = [...this.order, ...this.racers.filter(r => !r.fin).sort((a, b) => b.s - a.s)];
    if (racing && this.raceT > MAX_RACE_SECONDS) { this.forceFinish(); return; }
    if (racing && !this.order.length) {
      const lead = this.ranking[0];
      lead.leadTime += DT;
      if (this.lastLeader && lead !== this.lastLeader && this.raceT > 1) this.leadChanges++;
      this.lastLeader = lead;
      if (!this.midTaken && lead.s > this.end / 2) { this.midTaken = true; this.ranking.forEach((r, k) => { r.midRank = k + 1; }); }
    }
  }

  /** Finishing order with per-marble race stats. */
  results(): RaceEntry[] {
    const f = (x: number, d = 2) => +x.toFixed(d);
    return this.order.map(r => ({ m: r.id, p: r.place, t: f(r.time, 3), lead: f(r.leadTime), mid: r.midRank || r.place, top: f(r.topSpeed, 1) }));
  }

  private racerStep(r: Racer, racing: boolean) {
    const b = r.body, p = b.translation(), lv = b.linvel();
    const v = new Vector3(lv.x, lv.y, lv.z);
    const sp = v.length();
    if (sp > MAXV) v.multiplyScalar(MAXV / sp);
    if (v.y > MAX_UP) v.y = MAX_UP;
    this.updateProgress(r, p);
    if (!r.fin) for (const bz of this.boosts) if (r.s > bz.s0 && r.s < bz.s1) {
      const P0 = this.track.at(r.s), l = new Vector3(p.x, p.y, p.z).sub(P0.p).dot(P0.right);
      if (l > bz.l0 && l < bz.l1) v.addScaledVector(P0.fwd, BOOST * DT);
    }
    if (p.y < this.track.samples[r.idx].p.y - 2.5) { this.respawn(r, Math.max(0.9, r.s - 1.5)); this.stats.respawns++; return; }
    if (racing && !r.fin) {
      if (sp > r.topSpeed) r.topSpeed = Math.min(sp, MAXV);
      if (sp < 0.3) {
        r.still += DT;
        if (r.still > 2.4) {
          const P0 = this.track.at(r.s);
          v.addScaledVector(P0.fwd, 2.4).addScaledVector(P0.right, (this.rng() - 0.5) * 1.6); v.y += 1;
          r.still = 0; this.stats.unjams++;
        }
      } else r.still = 0;
      // Moving but going nowhere (riding the maze, batted back by a hammer over and over): after
      // 9 s without new ground, set the marble down 3 m further on. Deterministic like everything else.
      if (r.s > r.best + 0.5) { r.best = r.s; r.bestAt = this.raceT; }
      else if (this.raceT - r.bestAt > 9) { this.respawn(r, Math.min(this.slotStart - 0.5, r.best + 3)); r.best = r.s; r.bestAt = this.raceT; this.stats.unsticks++; return; }
      if (r.s > this.slotStart + 0.3) {
        r.fin = true; r.time = this.raceT; this.order.push(r); r.place = this.order.length;
        this.emit('finish', r);
        if (this.order.length === this.racers.length) { this.state = 'done'; this.emit('done'); }
      }
    }
    b.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
  }

  private updateProgress(r: Racer, pos: { x: number; y: number; z: number }) {
    const S = this.track.samples;
    let best = r.idx, bd = Infinity;
    for (let j = Math.max(0, r.idx - 12); j <= Math.min(S.length - 1, r.idx + 30); j++) {
      const q = S[j].p, dx = pos.x - q.x, dy = (pos.y - q.y) * 1.5, dz = pos.z - q.z, dd = dx * dx + dy * dy + dz * dz;
      if (dd < bd) { bd = dd; best = j; }
    }
    r.idx = best;
    const a = S[Math.max(0, best - 1)], b = S[Math.min(S.length - 1, best + 1)], ab = b.p.clone().sub(a.p);
    const t = Math.min(1, Math.max(0, new Vector3(pos.x, pos.y, pos.z).sub(a.p).dot(ab) / ab.lengthSq()));
    r.s = a.s + t * (b.s - a.s);
  }

  private respawn(r: Racer, s: number) {
    const P0 = this.track.at(s), p = P0.p.clone().addScaledVector(UP, R + 0.08);
    r.body.setTranslation(p, true); r.body.setLinvel({ x: P0.fwd.x * 1.5, y: 0, z: P0.fwd.z * 1.5 }, true); r.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    r.idx = P0.i; r.s = s;
  }

  /** Safety net: if a race somehow cannot finish, rank the stragglers by distance covered. */
  forceFinish() {
    if (this.state === 'done') return;
    for (const r of this.racers.filter(x => !x.fin).sort((a, b) => b.s - a.s)) {
      r.fin = true; r.time = this.raceT + (this.end - r.s) / 4; this.order.push(r); r.place = this.order.length; this.emit('finish', r);
    }
    this.state = 'done'; this.emit('done');
  }

  free() { this.eq.free(); this.world.free(); }
}
