import { Vector3 } from 'three';

export const UP = new Vector3(0, 1, 0);
const STEP = 0.5; // metres between track samples

/** One piece of a track layout. Slopes are drop per metre. */
export type Section =
  /** open: no floor or walls (a drum supplies them). wave: [height, count] humps for moguls. */
  | { k: 'straight'; len: number; w?: number; slope?: number; open?: boolean; wave?: [number, number] }
  | { k: 'arc'; deg: number; r: number; slope?: number }
  | { k: 'mark'; name: string };

export interface Sample { p: Vector3; h: number; w: number; s: number; k: number; open?: boolean }
export interface TrackPoint { p: Vector3; h: number; w: number; fwd: Vector3; right: Vector3; i: number }

export const rightOf = (h: number) => new Vector3(Math.cos(h), 0, -Math.sin(h));

/** The centreline of a track, sampled every half metre, with named marks for placing obstacles. */
export class TrackPath {
  readonly samples: Sample[] = [];
  readonly marks: Record<string, number> = {};
  readonly length: number;

  constructor(sections: Section[], startWidth: number) {
    let x = 0, y = 0, z = 0, h = 0, s = 0, w = startWidth;
    let lift = 0, open = false;
    const push = (k: number) => this.samples.push({ p: new Vector3(x, y + lift, z), h, w, s, k, open });
    push(0.1);
    for (const sec of sections) {
      if (sec.k === 'mark') { this.marks[sec.name] = s; continue; }
      const k = sec.slope ?? 0.18;
      if (sec.k === 'straight') {
        const w0 = w, w1 = sec.w ?? w, n = Math.max(1, Math.ceil(sec.len / (sec.wave ? STEP / 2 : STEP))), d = sec.len / n;
        open = !!sec.open;
        for (let i = 1; i <= n; i++) {
          x += Math.sin(h) * d; z += Math.cos(h) * d; y -= k * d; s += d; w = w0 + (w1 - w0) * i / n;
          lift = sec.wave ? sec.wave[0] * Math.sin(Math.PI * sec.wave[1] * i / n) ** 2 : 0;
          push(k);
        }
        open = false; lift = 0;
      } else {
        const a = sec.deg * Math.PI / 180, len = Math.abs(a) * sec.r, n = Math.ceil(len / STEP), d = len / n, da = a / n;
        for (let i = 1; i <= n; i++) {
          h += da / 2; x += Math.sin(h) * d; z += Math.cos(h) * d; h += da / 2; y -= k * d; s += d; push(k);
        }
      }
    }
    this.length = s;
  }

  mark(name: string): number {
    const v = this.marks[name];
    if (v === undefined) throw new Error(`Track has no mark "${name}"`);
    return v;
  }

  at(s: number): TrackPoint {
    const S = this.samples;
    s = Math.min(Math.max(s, 0), this.length);
    let lo = 0, hi = S.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m].s < s) lo = m; else hi = m; }
    const a = S[lo], b = S[hi], t = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
    const h = a.h + (b.h - a.h) * t;
    return { p: a.p.clone().lerp(b.p, t), h, w: a.w + (b.w - a.w) * t, fwd: b.p.clone().sub(a.p).normalize(), right: rightOf(h), i: hi };
  }

  /** World point at distance s along the track, l metres to the right of centre, raised by up. */
  point(s: number, l: number, up = 0): Vector3 {
    const T = this.at(s);
    return T.p.addScaledVector(T.right, l).addScaledVector(UP, up);
  }
}

/** Orthonormal frame whose Z runs along d, X is horizontal and Y is "up" off the slope. */
export function frameOf(d: Vector3) {
  const Z = d.clone().normalize();
  const X = new Vector3(Z.z, 0, -Z.x).normalize();
  return { X, Y: new Vector3().crossVectors(Z, X), Z };
}
