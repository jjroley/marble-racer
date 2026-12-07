export type Pattern = 'swirl' | 'stripes' | 'dots' | 'glass';

/** How a marble looks. */
export interface Look {
  name: string;
  color: string;
  accent: string;
  pattern: Pattern;
}

/** Six physics stats, each rated 1-5 stars. Index order matches STATS. */
export type StatLine = number[];

/** A marble in the league. */
export interface Marble extends Look {
  id: string;
  nickname: string;
  hometown: string;
  bio: string;
  stats: StatLine;
  /** Shared leagues: the player who owns this marble (not set for your own or computer marbles). */
  owner?: string;
}

export const PATTERNS: { id: Pattern; label: string }[] = [
  { id: 'swirl', label: 'Swirl' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'dots', label: 'Dots' },
  { id: 'glass', label: 'Glass' },
];

const BASE_MASS = (4 / 3) * Math.PI * 0.3 ** 3; // density 1, radius 0.3

/**
 * Each star is a very small step. Three stars is the neutral marble the league used before.
 * Values are indexed by stars - 1.
 */
export const STATS = [
  { id: 'weight', label: 'Weight', desc: 'Heavier marbles push through traffic; lighter ones get knocked around.', values: [0.9, 0.95, 1, 1.05, 1.1] },
  { id: 'bounce', label: 'Bounce', desc: 'How much speed it keeps when it hits something.', values: [0.52, 0.56, 0.6, 0.64, 0.68] },
  { id: 'grip', label: 'Grip', desc: 'Friction with the track. More grip rolls true, less grip slides.', values: [0.4, 0.45, 0.5, 0.55, 0.6] },
  { id: 'aero', label: 'Aero', desc: 'Less air drag, so it holds speed on long straights.', values: [0.03, 0.025, 0.02, 0.015, 0.01] },
  { id: 'spin', label: 'Spin', desc: 'How freely it keeps spinning once it gets rolling.', values: [0.03, 0.025, 0.02, 0.015, 0.01] },
  { id: 'core', label: 'Core', desc: 'Weight near the centre. A lighter core spins up faster out of corners.', values: [0.44, 0.42, 0.4, 0.38, 0.36] },
] as const;
export const NEUTRAL: StatLine = [3, 3, 3, 3, 3, 3];

/** Exact physics a marble races with. */
export type Phys =
  | { mass: number; inertia: number; friction: number; restitution: number; linDamp: number; angDamp: number }
  | { density: number; friction: number; restitution: number; linDamp: number; angDamp: number }; // legacy races

export const cleanStats = (s: unknown): StatLine =>
  Array.isArray(s) && s.length === STATS.length && s.every(v => Number.isInteger(v) && v >= 1 && v <= 5) ? [...s] : [...NEUTRAL];

export function physOf(stats: StatLine): Phys {
  const v = (i: number) => STATS[i].values[Math.min(5, Math.max(1, stats[i] ?? 3)) - 1];
  const mass = BASE_MASS * v(0);
  return { mass, inertia: v(5) * mass * 0.09, friction: v(2), restitution: v(1), linDamp: v(3), angDamp: v(4) };
}

// ---------- legacy: the racing styles used before star stats (kept so old races replay exactly) ----------
export type TraitId = 'balanced' | 'heavy' | 'light' | 'bouncy' | 'grippy' | 'slick';
const LEGACY_TRAITS: Record<TraitId, { density: number; friction: number; restitution: number }> = {
  balanced: { density: 1, friction: 0.5, restitution: 0.6 },
  heavy: { density: 1.06, friction: 0.5, restitution: 0.58 },
  light: { density: 0.85, friction: 0.5, restitution: 0.6 },
  bouncy: { density: 1, friction: 0.5, restitution: 0.66 },
  grippy: { density: 1, friction: 0.68, restitution: 0.58 },
  slick: { density: 1, friction: 0.32, restitution: 0.6 },
};
export const legacyPhys = (t: TraitId | undefined): Phys => ({ ...(LEGACY_TRAITS[t ?? 'balanced'] ?? LEGACY_TRAITS.balanced), linDamp: 0.02, angDamp: 0.02 });

/** Starting stars that echo each old racing style. */
export const STARS_FROM_TRAIT: Record<TraitId, StatLine> = {
  balanced: [3, 3, 3, 3, 3, 3],
  heavy: [5, 2, 3, 3, 3, 3],
  light: [1, 3, 3, 3, 3, 3],
  bouncy: [3, 5, 3, 3, 3, 3],
  grippy: [3, 3, 5, 3, 3, 3],
  slick: [3, 3, 1, 3, 3, 3],
};
