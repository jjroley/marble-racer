export type Pattern = 'swirl' | 'stripes' | 'dots' | 'glass';
export type TraitId = 'balanced' | 'heavy' | 'light' | 'bouncy' | 'grippy' | 'slick';

/** How a marble looks. */
export interface Look {
  name: string;
  color: string;
  accent: string;
  pattern: Pattern;
}

/** A marble in the league: look plus a physical trait and a personality. */
export interface Marble extends Look {
  id: string;
  trait: TraitId;
  nickname: string;
  hometown: string;
  bio: string;
}

export const PATTERNS: { id: Pattern; label: string }[] = [
  { id: 'swirl', label: 'Swirl' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'dots', label: 'Dots' },
  { id: 'glass', label: 'Glass' },
];

/** Small physical differences. Every trait is a trade-off, none is strictly better. */
export const TRAITS: Record<TraitId, { label: string; desc: string; density: number; friction: number; restitution: number }> = {
  balanced: { label: 'All-rounder', desc: 'No strengths, no weaknesses.', density: 1, friction: 0.5, restitution: 0.6 },
  heavy: { label: 'Heavyweight', desc: 'Shoves others aside, bounces less.', density: 1.06, friction: 0.5, restitution: 0.58 },
  light: { label: 'Featherweight', desc: 'Nimble, but easily knocked around.', density: 0.85, friction: 0.5, restitution: 0.6 },
  bouncy: { label: 'Bouncer', desc: 'Springs off everything it touches.', density: 1, friction: 0.5, restitution: 0.66 },
  grippy: { label: 'Grinder', desc: 'Sticks to the floor and holds its line.', density: 1, friction: 0.68, restitution: 0.58 },
  slick: { label: 'Slider', desc: 'Skates instead of rolling. Unpredictable.', density: 1, friction: 0.32, restitution: 0.6 },
};
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];
