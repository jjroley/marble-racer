import type { Section } from './path';

/**
 * Tracks are pure data: a list of sections (straights, arcs and named marks) and a list of
 * obstacles placed relative to those marks. `at` is metres past the mark, `l` is metres right
 * of the centreline (negative = left).
 */
export type Obstacle =
  | { t: 'peg'; m: string; at: number; l: number }
  | { t: 'bumper'; m: string; at: number; l: number }
  | { t: 'spinner'; m: string; at: number; rad: number; speed: number; l: number; phase: number }
  | { t: 'wallWedge'; m: string; at: number; side: -1 | 1 }
  | { t: 'wedge'; m: string; pts: [number, number][]; color: string }
  | { t: 'ramp'; m: string; at: number }
  | { t: 'gate'; m: string; at: number; period: number; phase: number }
  | { t: 'slider'; m: string; at: number; amp: number; period: number; phase: number }
  | { t: 'boost'; m: string; at: number; len: number; l: number; w: number }
  | { t: 'divider'; m: string; from: number; to: number };

export interface TrackTheme {
  floor: string; stripe: string; side: string;
  sky: [string, string, string]; fog: string; ground: string; pillar: string;
}

export interface TrackSpec {
  id: string;
  name: string;
  blurb: string;
  theme: TrackTheme;
  startWidth: number;
  sections: Section[];
  obstacles: Obstacle[];
}

const st = (len: number, w?: number, slope?: number): Section => ({ k: 'straight', len, w, slope });
const ar = (deg: number, r: number, slope?: number): Section => ({ k: 'arc', deg, r, slope });
const mk = (name: string): Section => ({ k: 'mark', name });

const peg = (m: string, at: number, l: number): Obstacle => ({ t: 'peg', m, at, l });
const bumper = (m: string, at: number, l: number): Obstacle => ({ t: 'bumper', m, at, l });
const spinner = (m: string, at: number, rad: number, speed: number, l = 0, phase = 0): Obstacle => ({ t: 'spinner', m, at, rad, speed, l, phase });
const wallWedge = (m: string, at: number, side: -1 | 1): Obstacle => ({ t: 'wallWedge', m, at, side });
const splitter = (m: string, at: number): Obstacle => ({ t: 'wedge', m, pts: [[at, 0], [at + 1.2, -0.55], [at + 1.2, 0.55]], color: '#2f6fe8' });
const ramp = (m: string, at: number): Obstacle => ({ t: 'ramp', m, at });
const gate = (m: string, at: number, period: number, phase: number): Obstacle => ({ t: 'gate', m, at, period, phase });
const slider = (m: string, at: number, amp: number, period: number, phase: number): Obstacle => ({ t: 'slider', m, at, amp, period, phase });
const boost = (m: string, at: number, len: number, l: number, w: number): Obstacle => ({ t: 'boost', m, at, len, l, w });
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export const SUNSET_SPEEDWAY: TrackSpec = {
  id: 'sunset-speedway',
  name: 'Sunset Speedway',
  blurb: 'The original. Twin spinners, three timed barriers, a split-lane gamble and two spirals.',
  theme: { floor: '#ff7a2e', stripe: '#ff9447', side: '#d4521b', sky: ['#5fb8ee', '#a9dcf7', '#fdf1dc'], fog: '#d9eef7', ground: '#f1dfb8', pillar: '#fff7ea' },
  startWidth: 4.2,
  sections: [
    st(5, 4.2, 0.14), st(3, 2.6, 0.24), mk('arc1'), ar(90, 6, 0.18),
    mk('chute'), st(7, 1.5, 0.22), st(3, 6, 0.16),
    mk('spin'), st(6, 6, 0.14), st(3, 3, 0.18), ar(-120, 5.5, 0.18),
    mk('wedges'), st(11, 3, 0.18),
    mk('toll'), st(4, 3, 0.12),
    mk('drop'), st(4, 2.6, 0.32),
    mk('jump'), st(5, 3, 0.14), st(3, 6.5, 0.16),
    mk('plinko'), st(8, 6.5, 0.3), st(3, 3, 0.18),
    mk('helix'), ar(360, 5, 0.18),
    mk('chicane'), st(3, 3, 0.18), st(2, 5, 0.16),
    mk('spin2'), st(4, 5, 0.14), st(2.5, 3, 0.18), ar(-90, 6, 0.18),
    mk('ess'), st(2, 1.6, 0.2), ar(45, 5, 0.2), ar(-45, 5, 0.2), st(3, 4.4, 0.16),
    mk('lanes'), st(12, 4.4, 0.18), st(2, 3, 0.18),
    mk('arc2'), ar(140, 6, 0.18), st(2, 5, 0.16),
    mk('slide'), st(7, 5, 0.15), st(2, 3, 0.18),
    mk('stairs'), ...range(3).flatMap(() => [st(2, 3, 0.45), st(2, 3, 0.04)]),
    mk('toll2'), st(4, 3, 0.12),
    mk('arc3'), ar(-100, 7, 0.18), st(3, 7, 0.16),
    mk('bowl'), st(10, 7, 0.22), st(3, 3, 0.18),
    mk('helix2'), ar(-540, 5, 0.2),
    mk('zig'), st(14, 2.6, 0.2), st(2, 5, 0.16),
    mk('spin3'), st(4, 5, 0.14), st(2, 3, 0.18), ar(90, 6, 0.18),
    mk('chute2'), st(6, 1.4, 0.26), st(3, 6, 0.16),
    mk('plinko2'), st(9, 6, 0.28), st(3, 3, 0.18),
    mk('toll3'), st(4, 3, 0.12), ar(-60, 6, 0.18), st(2, 3.2, 0.16),
    mk('funnel'), st(5, 0.8, 0.14),
    mk('slot'), st(4.6, 0.8, 0.04),
  ],
  obstacles: [
    ...range(3).map(i => peg('arc1', 2.5 + i * 3, i % 2 ? 0.5 : -0.5)),
    boost('chute', 1.5, 2.5, 0, 1.2),
    spinner('spin', 3, 0.95, 3.4, -1.35, 0), spinner('spin', 3, 0.95, -3.4, 1.35, Math.PI / 4),
    wallWedge('wedges', 1.5, -1), wallWedge('wedges', 4.5, 1), wallWedge('wedges', 7.5, -1), peg('wedges', 9.9, 0.5),
    gate('toll', 2, 3.4, 0),
    ramp('jump', 1.2),
    ...[-1.65, -0.55, 0.55, 1.65].flatMap(l => [peg('plinko', 1.5, l), peg('plinko', 5.7, l)]),
    ...[-1.6, 0, 1.6].map(l => bumper('plinko', 3.6, l)),
    ...range(4).map(i => peg('helix', 6 + i * 7, i % 2 ? 0.6 : -0.6)),
    splitter('chicane', 1.2),
    spinner('spin2', 2, 1.55, -3),
    // split lanes: boosts and a wedge on the left, a peg slalom on the right
    splitter('lanes', 0), { t: 'divider', m: 'lanes', from: 1.2, to: 11.6 },
    boost('lanes', 2.5, 2, -1.1, 1.5), boost('lanes', 8, 2, -1.1, 1.5),
    { t: 'wedge', m: 'lanes', pts: [[5, -2.25], [6.5, -2.25], [6, -1.4]], color: '#ffd23f' },
    ...([[3, 1.14], [5, 0.85], [7, 1.45], [9.5, 1.14]] as const).map(([s, l]) => peg('lanes', s, l)),
    bumper('arc2', 5, 0), bumper('arc2', 10, 0),
    slider('slide', 2, 1, 2.2, 0), slider('slide', 5, 1, 2.2, Math.PI),
    peg('stairs', 3, 0), peg('stairs', 7, -0.7), peg('stairs', 7, 0.7), peg('stairs', 11, 0),
    gate('toll2', 2, 2.6, 1.1),
    ...[-2.2, 0, 2.2].map(l => bumper('bowl', 2, l)),
    spinner('bowl', 5, 0.9, 3.8), bumper('bowl', 5, -2.3), bumper('bowl', 5, 2.3),
    bumper('bowl', 8, -1.2), bumper('bowl', 8, 1.2),
    ...range(8).map(i => peg('helix2', 4 + i * 5, i % 2 ? 0.6 : -0.6)),
    boost('helix2', 20, 2, 0, 1.4),
    ...[1, 3.8, 6.6, 9.4].map((s, i) => wallWedge('zig', s, i % 2 ? 1 : -1)), boost('zig', 11.8, 2, 0, 1.4),
    spinner('spin3', 2, 1.55, 3.6),
    boost('chute2', 2, 2.5, 0, 1.1),
    ...range(4).flatMap(r => (r % 2 ? [-1.5, -0.5, 0.5, 1.5] : [-2, -1, 0, 1, 2]).map(l => peg('plinko2', 1.4 + r * 1.9, l))),
    bumper('plinko2', 8.6, -1.4), bumper('plinko2', 8.6, 1.4),
    gate('toll3', 2, 3, 0.4),
  ],
};


export const GLACIER_PASS: TrackSpec = {
  id: 'glacier-pass',
  name: 'Glacier Pass',
  blurb: 'Fast and icy. Hairpins, sweeping sliders, a bumper field and a double spiral.',
  theme: { floor: '#6cc3ef', stripe: '#9ad8f7', side: '#2f86bf', sky: ['#3f86cf', '#bfe3f7', '#f3f9ff'], fog: '#e3f1fb', ground: '#f4f9ff', pillar: '#ffffff' },
  startWidth: 4.2,
  sections: [
    st(5, 4.2, 0.14), mk('drop1'), st(4, 3, 0.26), ar(-100, 7, 0.2),
    mk('slalom'), st(12, 3, 0.2), ar(120, 5, 0.2),
    st(3, 6, 0.16), mk('sweep'), st(9, 6, 0.15), st(3, 2.6, 0.2),
    mk('chute'), st(8, 1.5, 0.25), st(2, 3, 0.18),
    mk('hair1'), ar(170, 4.5, 0.16), st(3, 3, 0.2),
    mk('gate1'), st(4, 3, 0.12),
    mk('drop2'), st(5, 2.8, 0.34),
    mk('jump'), st(5, 3, 0.14), st(3, 7, 0.16),
    mk('bumpers'), st(10, 7, 0.22), st(3, 2.8, 0.18),
    mk('hair2'), ar(-170, 4.5, 0.16),
    mk('zig'), st(12, 2.8, 0.2),
    mk('helix'), ar(720, 5.5, 0.17),
    st(2, 6, 0.16), mk('spinners'), st(10, 6, 0.14), st(3, 3, 0.18),
    ar(-90, 6, 0.18),
    st(3, 4.4, 0.16), mk('lanes'), st(12, 4.4, 0.18), st(2, 3, 0.18),
    ar(90, 6, 0.18),
    mk('gate2'), st(4, 3, 0.12), st(2, 3.2, 0.16),
    mk('funnel'), st(5, 0.8, 0.14),
    mk('slot'), st(4.6, 0.8, 0.04),
  ],
  obstacles: [
    ...range(6).map(i => peg('slalom', 1.5 + i * 2, i % 2 ? -0.6 : 0.6)),
    slider('sweep', 2, 1.6, 2.4, 0), spinner('sweep', 5, 0.9, 3.6), slider('sweep', 8, 1.6, 2.4, Math.PI),
    boost('chute', 2, 3, 0, 1.1),
    gate('gate1', 2, 3.2, 0.7),
    ramp('jump', 1.2),
    ...[-2.4, -0.8, 0.8, 2.4].flatMap(l => [bumper('bumpers', 2, l), bumper('bumpers', 8, l)]),
    ...[-1.6, 0, 1.6].map(l => bumper('bumpers', 5, l)),
    ...[1, 3.8, 6.6, 9.4].map((s, i) => wallWedge('zig', s, i % 2 ? -1 : 1)), boost('zig', 10.5, 1.4, 0, 1.4),
    ...range(10).map(i => peg('helix', 3 + i * 6, i % 2 ? 0.55 : -0.55)),
    boost('helix', 34, 2, 0, 1.4),
    spinner('spinners', 3, 0.95, -3.4, -1.4, 0), spinner('spinners', 3, 0.95, 3.4, 1.4, Math.PI / 4), spinner('spinners', 7.5, 1.5, 3),
    splitter('lanes', 0), { t: 'divider', m: 'lanes', from: 1.2, to: 11.6 },
    boost('lanes', 2.5, 2, 1.1, 1.5), boost('lanes', 8, 2, 1.1, 1.5),
    { t: 'wedge', m: 'lanes', pts: [[5, 2.25], [6.5, 2.25], [6, 1.4]], color: '#ffd23f' },
    ...([[3, -1.14], [5, -0.85], [7, -1.45], [9.5, -1.14]] as const).map(([s, l]) => peg('lanes', s, l)),
    gate('gate2', 2, 2.8, 0.2),
  ],
};

export const JUNGLE_RUN: TrackSpec = {
  id: 'jungle-run',
  name: 'Jungle Run',
  blurb: 'Tight and technical. S-bends, a four-step staircase, triple sliders and a pegboard.',
  theme: { floor: '#3fae5a', stripe: '#5cc674', side: '#2a7a3e', sky: ['#3fa6bf', '#bfe8d6', '#fff3cf'], fog: '#dcefe0', ground: '#a7d27f', pillar: '#8a5a34' },
  startWidth: 4.2,
  sections: [
    st(5, 4.2, 0.14), st(3, 2.4, 0.24),
    mk('ess1'), ar(60, 5, 0.2), ar(-60, 5, 0.2), ar(60, 5, 0.2),
    mk('stairs'), ...range(4).flatMap(() => [st(2, 2.6, 0.45), st(2, 2.6, 0.04)]),
    st(3, 7, 0.16), mk('bowl'), st(10, 7, 0.2), st(3, 3, 0.18),
    ar(-110, 6, 0.18),
    st(2, 5, 0.16), mk('sliders'), st(10, 5, 0.15), st(2, 3, 0.18),
    mk('helix'), ar(-360, 5, 0.18),
    mk('wedges'), st(14, 3, 0.2),
    mk('gate1'), st(4, 3, 0.12), ar(130, 6, 0.18),
    mk('chute'), st(7, 1.4, 0.24), st(3, 6.5, 0.16),
    mk('plinko'), st(10, 6.5, 0.27), st(3, 3, 0.18),
    mk('ess2'), ar(-50, 6, 0.2), ar(50, 6, 0.2), ar(-50, 6, 0.2),
    mk('drop'), st(5, 2.6, 0.34),
    mk('jump'), st(5, 3, 0.14), st(2, 5, 0.16),
    mk('spin'), st(4, 5, 0.14), st(2, 3, 0.18),
    ar(-80, 6, 0.18),
    mk('gate2'), st(4, 3, 0.12), st(2, 3.2, 0.16),
    mk('funnel'), st(5, 0.8, 0.14),
    mk('slot'), st(4.6, 0.8, 0.04),
  ],
  obstacles: [
    peg('ess1', 2, 0), peg('ess1', 7, 0), peg('ess1', 12, 0),
    peg('stairs', 3, 0), peg('stairs', 7, -0.45), peg('stairs', 7, 0.45), peg('stairs', 11, 0), peg('stairs', 15, -0.45), peg('stairs', 15, 0.45),
    spinner('bowl', 3, 1, 3.2), bumper('bowl', 3, -2.5), bumper('bowl', 3, 2.5),
    ...[-1.5, 0, 1.5].map(l => bumper('bowl', 7, l)),
    slider('sliders', 2, 1.3, 2, 0), slider('sliders', 5, 1.3, 2, 2.1), slider('sliders', 8, 1.3, 2, 4.2),
    ...range(4).map(i => peg('helix', 4 + i * 7, i % 2 ? 0.6 : -0.6)), boost('helix', 15, 2, 0, 1.4),
    ...[1, 4, 7, 10].map((s, i) => wallWedge('wedges', s, i % 2 ? 1 : -1)), splitter('wedges', 12.5),
    gate('gate1', 2, 3, 1.3),
    boost('chute', 2, 2.5, 0, 1.1),
    ...range(4).flatMap(r => (r % 2 ? [-1.65, -0.55, 0.55, 1.65] : [-2.2, -1.1, 0, 1.1, 2.2]).map(l => peg('plinko', 1.4 + r * 2, l))),
    bumper('plinko', 9.2, -1.5), bumper('plinko', 9.2, 1.5),
    peg('ess2', 3, 0), peg('ess2', 8, 0),
    ramp('jump', 1.2),
    spinner('spin', 2, 1.55, -3.4),
    gate('gate2', 2, 2.6, 0.5),
  ],
};

export const TRACKS: TrackSpec[] = [SUNSET_SPEEDWAY, GLACIER_PASS, JUNGLE_RUN];
export const trackById = (id: string) => TRACKS.find(t => t.id === id) ?? SUNSET_SPEEDWAY;
