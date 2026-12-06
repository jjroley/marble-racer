export type Pattern = 'swirl' | 'stripes' | 'dots' | 'glass';

/** How a marble looks. The player's marble is one of these, saved in their progress. */
export interface Look {
  name: string;
  color: string;
  accent: string;
  pattern: Pattern;
}

export const PATTERNS: { id: Pattern; label: string }[] = [
  { id: 'swirl', label: 'Swirl' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'dots', label: 'Dots' },
  { id: 'glass', label: 'Glass' },
];
