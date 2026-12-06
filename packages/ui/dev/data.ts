import type { CategoryId, GameMeta } from '@polyforge/ui';
import type { UiSettings } from '@polyforge/ui';

/**
 * Placeholder art as inline SVG data URIs: stylized miniature-landscape
 * compositions — layered hills, a sun disc and small token diamonds. No
 * downloads.
 */
function landscape(a: string, b: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${a}"/>
      <stop offset="1" stop-color="${b}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="225" fill="url(#sky)"/>
  <circle cx="312" cy="56" r="24" fill="#fff" opacity="0.5"/>
  <path d="M0 138 L84 92 L168 138 L262 88 L340 132 L400 108 L400 225 L0 225 Z" fill="#0b1408" opacity="0.14"/>
  <path d="M0 156 L92 116 L182 158 L276 120 L400 152 L400 225 L0 225 Z" fill="#0b1408" opacity="0.2"/>
  <path d="M0 178 Q90 152 200 176 T400 170 L400 225 L0 225 Z" fill="#0b1408" opacity="0.28"/>
  <path d="M118 66 l12 12 -12 12 -12 -12 Z" fill="#fff" opacity="0.66"/>
  <path d="M118 66 l12 12 -12 12 -12 -12 Z" fill="${accent}" opacity="0.5"/>
  <path d="M262 96 l9 9 -9 9 -9 -9 Z" fill="#fff" opacity="0.5"/>
  <ellipse cx="200" cy="196" rx="120" ry="14" fill="#fff" opacity="0.14"/>
</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function shot(a: string, b: string, accent: string, seed: number): string {
  const x = 60 + ((seed * 97) % 260);
  const y = 58 + ((seed * 53) % 80);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225">
  <defs>
    <linearGradient id="g${seed}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${a}"/>
      <stop offset="1" stop-color="${b}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="225" fill="url(#g${seed})"/>
  <path d="M0 168 L110 128 L230 172 L330 140 L400 158 L400 225 L0 225 Z" fill="#0b1408" opacity="0.18"/>
  <ellipse cx="${x}" cy="${y + 62}" rx="64" ry="12" fill="#000" opacity="0.22"/>
  <circle cx="${x}" cy="${y}" r="22" fill="${accent}"/>
  <circle cx="${x + 7}" cy="${y - 7}" r="8" fill="#fff" opacity="0.6"/>
  <path d="M320 44 l10 10 -10 10 -10 -10 Z" fill="#fff" opacity="0.5"/>
</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

interface Seedling {
  id: string;
  title: string;
  tagline: string;
  description: string;
  howToPlay: string[];
  controls: GameMeta['controls'];
  tips?: string[];
  category: CategoryId;
  difficulty: GameMeta['difficulty'];
  status: GameMeta['status'];
  accent: string;
  accent2: string;
  surface: string;
  modes: GameMeta['modes'];
  orientation?: GameMeta['orientation'];
}

const SEEDS: Seedling[] = [
  {
    id: 'bonsai-falls',
    title: 'Bonsai Falls',
    tagline: 'Miniature golf through a cliffside garden, one improbable bounce at a time.',
    description:
      'Putt across floating zen gardens, mossy ledges and water wheels. Read the slope, respect the wind chimes, and sink improbable hole-in-ones for the daily board.',
    howToPlay: [
      'Aim with the mouse, then drag back to set power.',
      'Bank shots off stones and roots — soft touches roll true.',
      'Par or better on a seeded daily course earns a ranked score.',
    ],
    controls: [
      { device: 'mouse', label: 'Drag to putt' },
      { device: 'keyboard', label: 'R — restart hole' },
      { device: 'touch', label: 'Drag anywhere to aim' },
    ],
    tips: ['The wind chimes hint at crosswind strength.', 'A downhill putt loses half its power.'],
    category: 'physics',
    difficulty: 'medium',
    status: 'flagship',
    accent: '#8fd77a',
    accent2: '#f5e4b4',
    surface: '#18211a',
    modes: [
      {
        id: 'daily',
        name: 'Daily course',
        description: 'Nine seeded holes, one attempt, ranked.',
        seeded: true,
        leaderboard: true,
        scoring: 'lower',
        players: { min: 1, max: 1 },
        scoreRange: { min: 9, max: 90 },
      },
      { id: 'free', name: 'Free play', description: 'Any hole, no pressure.' },
    ],
  },
  {
    id: 'kart-koi',
    title: 'Kart Koi',
    tagline: 'Pond racing with drift-heavy karts, lantern boosts and zero respect for lanes.',
    description:
      'Race around a moonlit koi pond in hand-painted karts. Chain drifts to charge lantern boosts, cut through lily gaps, and hold the racing line while the pack slides wide.',
    howToPlay: [
      'Hold drift through corners to build lantern charge.',
      'Release the boost on the exit kerb, never mid-corner.',
      'Three laps; the ghost of your best lap paces you.',
    ],
    controls: [
      { device: 'keyboard', label: 'Arrows — steer' },
      { device: 'keyboard', label: 'Space — drift' },
      { device: 'gamepad', label: 'RT — throttle' },
      { device: 'touch', label: 'Left stick — steer' },
    ],
    category: 'action',
    difficulty: 'hard',
    status: 'flagship',
    accent: '#ff8a5c',
    accent2: '#ffd9a0',
    surface: '#241a18',
    modes: [
      {
        id: 'grand-prix',
        name: 'Grand prix',
        description: 'Three laps against ghost pacing.',
        leaderboard: true,
        players: { min: 1, max: 4 },
        scoreRange: { min: 0, max: 600000 },
      },
      { id: 'time-trial', name: 'Time trial', seeded: true, leaderboard: true, scoring: 'lower' },
    ],
    orientation: 'landscape',
  },
  {
    id: 'sky-stitch',
    title: 'Sky Stitch',
    tagline: 'Sew floating islands together with bridges that obey load and weather.',
    description:
      'A calm-building puzzle: connect islands with planks and cable so couriers can cross. Wind picks up in later chapters; too much sway and the whole archipelago unravels.',
    howToPlay: [
      'Place anchors, then drag to tension a plank.',
      'Cables hold tension but nothing else — brace them.',
      'Finish under budget for a perfect rating.',
    ],
    controls: [
      { device: 'mouse', label: 'Place and drag' },
      { device: 'touch', label: 'Tap anchors' },
    ],
    category: 'builder',
    difficulty: 'medium',
    status: 'flagship',
    accent: '#7fb8f5',
    accent2: '#e8f1ff',
    surface: '#171d26',
    modes: [
      { id: 'chapters', name: 'Chapters', description: '30 islands, each introducing one mechanic.' },
      { id: 'sandbox', name: 'Sandbox' },
    ],
  },
  {
    id: 'clay-couriers',
    title: 'Clay Couriers',
    tagline: 'A tiny city of clay pigeons with parcels and very strong opinions.',
    description:
      'Route couriers through rush hour without dropping a parcel. Signals, one-way lanes and grumpy customers turn each block into a small scheduling puzzle.',
    howToPlay: [
      'Tap a courier, then a destination, to set a route.',
      'Signals cycle — time the crossings.',
      'Parcels held too long bruise.',
    ],
    controls: [
      { device: 'mouse', label: 'Click to route' },
      { device: 'touch', label: 'Tap to route' },
    ],
    category: 'strategy',
    difficulty: 'medium',
    status: 'classic',
    accent: '#e8b05c',
    accent2: '#9a6bd0',
    surface: '#201d17',
    modes: [
      { id: 'shift', name: 'Morning shift' },
      { id: 'endless', name: 'Endless city' },
    ],
  },
  {
    id: 'tide-blocks',
    title: 'Tide Blocks',
    tagline: 'Stack glowing sea-glass before the tide redraws the shoreline.',
    description:
      'A gentle physics stacker. Waves shift the sand under you every few turns, so a tower that felt safe is suddenly leaning. Build high, build wide, stay dry.',
    howToPlay: [
      'Drag blocks from the tray onto your island.',
      'The tide re-shapes the shore every five placements.',
      'Survive ten tides to clear the run.',
    ],
    controls: [
      { device: 'mouse', label: 'Drag to place' },
      { device: 'keyboard', label: 'R — rotate' },
      { device: 'touch', label: 'Drag to place' },
    ],
    category: 'physics',
    difficulty: 'easy',
    status: 'classic',
    accent: '#5fd6b4',
    accent2: '#bff2e2',
    surface: '#122220',
    modes: [{ id: 'classic', name: 'Ten tides' }],
  },
  {
    id: 'nimbus-rally',
    title: 'Nimbus Rally',
    tagline: 'Glider races through cloud canyons, storms optional, bravery not.',
    description:
      'A breezy arcade glider. Ride thermals for height, thread canyon gates for speed, and dodge the odd thunderhead. Early beta — courses regenerate weekly.',
    howToPlay: [
      'Pitch with the stick, roll to turn tight.',
      'Gates add seconds; thermals add options.',
      'Land on the pad to bank your time.',
    ],
    controls: [
      { device: 'keyboard', label: 'Arrows — pitch and roll' },
      { device: 'gamepad', label: 'Left stick — fly' },
      { device: 'touch', label: 'Left stick — fly' },
    ],
    category: 'action',
    difficulty: 'easy',
    status: 'beta',
    accent: '#9ecbff',
    accent2: '#ffffff',
    surface: '#1a2029',
    modes: [{ id: 'weekly', name: 'Weekly canyon', seeded: true, leaderboard: true }],
  },
  {
    id: 'sable-signals',
    title: 'Sable Signals',
    tagline: 'Decode lighthouse beams before the fog swallows the fleet.',
    description:
      'A deduction game of rotating beams and honest fog. Each lighthouse tells a slanted truth; cross-reference them to guide every ship home without a scratch.',
    howToPlay: [
      'Rotate beams to match the pattern cards.',
      'Fog advances every wrong guess.',
      'Guide all five ships to win the night.',
    ],
    controls: [
      { device: 'mouse', label: 'Click a beam to rotate' },
      { device: 'touch', label: 'Tap a beam' },
    ],
    category: 'puzzle',
    difficulty: 'hard',
    status: 'classic',
    accent: '#d9c47a',
    accent2: '#4a5a78',
    surface: '#181a22',
    modes: [{ id: 'nightly', name: 'Nightly fleet', seeded: true, leaderboard: true }],
  },
  {
    id: 'fern-forge',
    title: 'Fern Forge',
    tagline: 'Grow a tabletop forest from spores, moss and misplaced lightning.',
    description:
      'A creative sandbox: seed ferns, carve streams with lightning, and watch a miniature biome settle. Exports a postcard of your forest when you are done.',
    howToPlay: [
      'Pick a seed type and tap the soil.',
      'Lightning carves; water follows carved paths.',
      'Postcards save to your gallery.',
    ],
    controls: [
      { device: 'mouse', label: 'Pick tools, click soil' },
      { device: 'touch', label: 'Pick tools, tap soil' },
    ],
    category: 'creative',
    difficulty: 'easy',
    status: 'beta',
    accent: '#a8d96c',
    accent2: '#6c8f4f',
    surface: '#161c14',
    modes: [{ id: 'sandbox', name: 'Sandbox' }],
  },
];

export const FAKE_GAMES: GameMeta[] = SEEDS.map((seed) => ({
  id: seed.id,
  title: seed.title,
  tagline: seed.tagline,
  description: seed.description,
  howToPlay: seed.howToPlay,
  controls: seed.controls,
  tips: seed.tips,
  category: seed.category,
  tags: [],
  difficulty: seed.difficulty,
  media: { poster: 'poster.jpg', thumbnail: 'thumb.jpg', screenshots: ['a.jpg', 'b.jpg', 'c.jpg'] },
  theme: { accent: seed.accent, accent2: seed.accent2, surface: seed.surface },
  modes: seed.modes,
  version: '1.0.0',
  status: seed.status,
  devices: ['desktop', 'mobile'],
  orientation: seed.orientation ?? 'both',
  posterUrl: landscape(seed.accent, seed.accent2, seed.accent),
  thumbnailUrl: landscape(seed.accent2, seed.accent, seed.accent2),
  screenshotUrls: [
    shot(seed.accent, seed.accent2, seed.accent, 1),
    shot(seed.accent2, seed.accent, seed.accent2, 2),
    shot(seed.accent, seed.accent, seed.accent2, 3),
  ],
}));

export const HERO_GAME = FAKE_GAMES[0] as GameMeta;
export const DETAIL_GAME = FAKE_GAMES[1] as GameMeta;

export const CATEGORIES: Array<{ id: CategoryId | 'all'; label: string; count?: number }> = [
  { id: 'all', label: 'All games', count: FAKE_GAMES.length },
  { id: 'physics', label: 'Physics', count: FAKE_GAMES.filter((g) => g.category === 'physics').length },
  { id: 'action', label: 'Action', count: FAKE_GAMES.filter((g) => g.category === 'action').length },
  { id: 'puzzle', label: 'Puzzle', count: FAKE_GAMES.filter((g) => g.category === 'puzzle').length },
  { id: 'builder', label: 'Builder', count: FAKE_GAMES.filter((g) => g.category === 'builder').length },
  { id: 'strategy', label: 'Strategy', count: FAKE_GAMES.filter((g) => g.category === 'strategy').length },
  { id: 'creative', label: 'Creative', count: FAKE_GAMES.filter((g) => g.category === 'creative').length },
];

export const DEV_SETTINGS: UiSettings = {
  quality: 'auto',
  masterVolume: 0.8,
  sfxVolume: 0.9,
  musicVolume: 0.6,
  muted: false,
  reducedMotion: null,
  showFps: true,
};
