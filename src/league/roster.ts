import { STARS_FROM_TRAIT, type Marble, type StatLine, type TraitId } from '../core/types';

export const PLAYER_ID = 'you';

/** The 24 league regulars. The player's marble makes 25. */
export const ROSTER: Marble[] = [
  { id: 'ruby', name: 'Ruby', nickname: 'The Red Comet', hometown: 'Redstone Quarry', color: '#e8344e', accent: '#ffd0d8', pattern: 'swirl', stats: [],
    bio: 'Won her first race before the paint was dry. Treats every straightaway like a personal insult to be settled.' },
  { id: 'cobalt', name: 'Cobalt', nickname: 'Old Blue', hometown: 'Harbor Glassworks', color: '#2f6fe8', accent: '#c4e6ff', pattern: 'swirl', stats: [],
    bio: 'The oldest marble on the circuit. Leans on the rail, refuses to be moved, and has outlasted three generations of rookies.' },
  { id: 'lime', name: 'Lime', nickname: 'Zest', hometown: 'Citrus Grove', color: '#4cc23a', accent: '#f4ff9e', pattern: 'stripes', stats: [],
    bio: 'Hyperactive and impossible to pin down. Ricochets first, asks questions later.' },
  { id: 'amber', name: 'Amber', nickname: 'Honey Badger', hometown: 'Golden Hills', color: '#f5a623', accent: '#fff3c4', pattern: 'swirl', stats: [],
    bio: 'Small, stubborn and allergic to giving up a position. Has been knocked off the racing line exactly zero times, according to Amber.' },
  { id: 'onyx', name: 'Onyx', nickname: 'The Void', hometown: 'Midnight Mine', color: '#23262e', accent: '#9fe8ff', pattern: 'swirl', stats: [],
    bio: 'Says nothing, shows nothing, slides through gaps that should not exist. Nobody has seen Onyx smile. Nobody is sure it can.' },
  { id: 'coral', name: 'Coral', nickname: 'Reef Runner', hometown: 'Sunken Bay', color: '#ff6a1f', accent: '#ffffff', pattern: 'dots', stats: [],
    bio: 'Grew up bouncing off rocks in the shallows. Thinks bumpers are a playground and the pack thinks Coral is a menace.' },
  { id: 'teal', name: 'Teal', nickname: 'Tidewater', hometown: 'Lagoon Flats', color: '#16b39a', accent: '#ffffff', pattern: 'stripes', stats: [],
    bio: 'Calm, steady, quietly consistent. Rarely wins, rarely loses, always somewhere in the mix when the points are counted.' },
  { id: 'pearl', name: 'Pearl', nickname: 'Duchess', hometown: 'Oyster Point', color: '#f4f1ea', accent: '#ffb36b', pattern: 'glass', stats: [],
    bio: 'Old money, polished finish. Considers scratches beneath her and would rather lose gracefully than win scuffed.' },
  { id: 'blaze', name: 'Blaze', nickname: 'Hothead', hometown: 'Ember Ridge', color: '#ff3b1f', accent: '#ffd23f', pattern: 'stripes', stats: [],
    bio: 'Starts every race at full throttle and every argument at full volume. Holds grudges against specific pegs.' },
  { id: 'frost', name: 'Frost', nickname: 'Cold Front', hometown: 'Glacier Pass', color: '#bfe8ff', accent: '#2f6fe8', pattern: 'glass', stats: [],
    bio: 'Local legend on the ice. Glides where others grind and never, ever looks back at the pack.' },
  { id: 'moss', name: 'Moss', nickname: 'Slow Burn', hometown: 'Fernwood', color: '#5b7f2a', accent: '#d8f0a0', pattern: 'dots', stats: [],
    bio: 'Never the fastest out of the gate. Always somehow there at the end, picking off tired marbles one by one.' },
  { id: 'plum', name: 'Plum', nickname: 'Sugarplum', hometown: 'Orchard Lane', color: '#7a2f6e', accent: '#ffc4ec', pattern: 'swirl', stats: [],
    bio: 'Sweet as anything off the track. On it, Plum will bounce you into a wall and apologise on the way past.' },
  { id: 'jinx', name: 'Jinx', nickname: 'Bad Luck', hometown: 'The Crossroads', color: '#111111', accent: '#ffd23f', pattern: 'stripes', stats: [],
    bio: 'Black and yellow like a warning sign. Rivals swear the barriers close early whenever Jinx is behind them.' },
  { id: 'bolt', name: 'Bolt', nickname: 'Lightning', hometown: 'Storm Coast', color: '#ffd23f', accent: '#23262e', pattern: 'stripes', stats: [],
    bio: 'Blindingly quick on the boost pads, famously fragile in traffic. Lives for clean air and hates a crowd.' },
  { id: 'tango', name: 'Tango', nickname: 'Two-Step', hometown: 'Dance Hall', color: '#ff4f8b', accent: '#fff3c4', pattern: 'swirl', stats: [],
    bio: 'Never takes a straight line when a swerve will do. Spinners are dance partners, walls are just suggestions.' },
  { id: 'granite', name: 'Granite', nickname: 'The Wall', hometown: 'Quarry Row', color: '#8a8f98', accent: '#f4f1ea', pattern: 'dots', stats: [],
    bio: 'Dense, grey and unbothered. Other marbles bounce off Granite; Granite does not bounce off anything.' },
  { id: 'marigold', name: 'Marigold', nickname: 'Sunny', hometown: 'Meadow End', color: '#ffb000', accent: '#ffffff', pattern: 'dots', stats: [],
    bio: 'Relentlessly cheerful. Waves at the crowd from fifth place. Somehow also waves from first place, which is worse.' },
  { id: 'indigo', name: 'Indigo', nickname: 'Night Owl', hometown: 'Twilight Hollow', color: '#3b2fbf', accent: '#9fe8ff', pattern: 'glass', stats: [],
    bio: 'Studies race footage until dawn. Knows every line on every track and will tell you about all of them.' },
  { id: 'clover', name: 'Clover', nickname: 'Lucky', hometown: 'Four Leaf Farm', color: '#1f9e4a', accent: '#ffffff', pattern: 'swirl', stats: [],
    bio: 'Gets every lucky bounce and insists it is all skill. The stats department is investigating.' },
  { id: 'rusty', name: 'Rusty', nickname: 'Scrapper', hometown: 'Old Railyard', color: '#b5531e', accent: '#ffb36b', pattern: 'stripes', stats: [],
    bio: 'Dented, chipped and proud of every mark. Wins ugly and likes it that way.' },
  { id: 'skye', name: 'Skye', nickname: 'Daydream', hometown: 'Cloud Point', color: '#6ec6ff', accent: '#ffffff', pattern: 'swirl', stats: [],
    bio: 'Floats through races in a world of her own. Occasionally wakes up in first place and looks as surprised as anyone.' },
  { id: 'pepper', name: 'Pepper', nickname: 'Spice', hometown: 'Market Street', color: '#c41e3a', accent: '#23262e', pattern: 'dots', stats: [],
    bio: 'Loud, fast and full of opinions about everyone else\'s racing lines. Bounces off bumpers like they owe money.' },
  { id: 'opal', name: 'Opal', nickname: 'The Oracle', hometown: 'Crystal Caves', color: '#e6f7f4', accent: '#e04fb0', pattern: 'glass', stats: [],
    bio: 'Claims to know who will win before the gate drops. Is right just often enough to be unbearable.' },
  { id: 'dash', name: 'Dash', nickname: 'The Rookie', hometown: 'Starting Line', color: '#e04fb0', accent: '#ffffff', pattern: 'stripes', stats: [],
    bio: 'Brand new, fresh out of the box and desperate to prove it. Has a lot of energy and very little patience.' },
];

/** Racing style each marble had before star stats. Only used to replay those older races exactly. */
export const LEGACY_TRAIT: Record<string, TraitId> = { ruby: 'balanced', cobalt: 'heavy', lime: 'light', amber: 'grippy', onyx: 'slick', coral: 'bouncy', teal: 'balanced', pearl: 'light', blaze: 'heavy', frost: 'slick', moss: 'grippy', plum: 'bouncy', jinx: 'balanced', bolt: 'light', tango: 'slick', granite: 'heavy', marigold: 'balanced', indigo: 'grippy', clover: 'balanced', rusty: 'heavy', skye: 'light', pepper: 'bouncy', opal: 'slick', dash: 'light' };

/** Starting stars: the old style, plus a personal quirk or two in aero, spin and core. */
function defaultStats(id: string): StatLine {
  const s = [...STARS_FROM_TRAIT[LEGACY_TRAIT[id] ?? 'balanced']];
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  for (const i of [3, 4, 5]) { s[i] = 2 + (h % 3); h = Math.floor(h / 3); }
  return s;
}
for (const m of ROSTER) m.stats = defaultStats(m.id);
