import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  Badge,
  Button,
  CategoryFilter,
  Countdown,
  ErrorScreen,
  FpsMeter,
  GameDetailPanel,
  GameGrid,
  HeroFeature,
  Hud,
  IconButton,
  LoadingScreen,
  Modal,
  PauseMenu,
  ProgressBar,
  ResultsScreen,
  SearchInput,
  SegmentedControl,
  SettingsPanel,
  Slider,
  SiteFooter,
  SiteHeader,
  ScreenshotGallery,
  Spinner,
  ThemeProvider,
  Toggle,
  TouchControls,
} from '@polyforge/ui';
import type {
  CategoryId,
  InputBindings,
  LoadProgress,
  Outcome,
  ThemePreference,
  UiSettings,
} from '@polyforge/ui';
import { CATEGORIES, DETAIL_GAME, DEV_SETTINGS, FAKE_GAMES, HERO_GAME } from './data';

const HUD_BINDINGS: InputBindings = {
  retry: { keys: ['KeyR'] },
  drop: { keys: ['KeyD'] },
  cam: { keys: ['KeyC'], touch: { kind: 'button', label: 'Cam', side: 'right', icon: 'action' } },
};

const TOUCH_BINDINGS: InputBindings = {
  steer: {
    keys: ['ArrowLeft', 'ArrowRight'],
    touch: { kind: 'stick', xAction: 'steer-x', yAction: 'steer-y' },
  },
  boost: { keys: ['Space'], touch: { kind: 'button', label: 'Boost', side: 'right', icon: 'boost' } },
  brake: { keys: ['ArrowDown'], touch: { kind: 'button', label: 'Brake', side: 'left', icon: 'down' } },
};

const DEMO_PROGRESS: LoadProgress = {
  loaded: 5,
  total: 12,
  fraction: 0.42,
  label: 'Streaming course 4 of 9',
};

const DEMO_OUTCOMES: Record<string, Outcome> = {
  win: {
    kind: 'win',
    title: 'Course cleared',
    subtitle: 'Two under par — the gallery applauds politely.',
    score: 12400,
    metrics: [
      { label: 'Putts', value: '31' },
      { label: 'Best hole', value: 'Birdie' },
      { label: 'Fairways', value: '7/9', emphasize: true },
    ],
    stars: 3,
    newBest: true,
    actions: [
      { id: 'replay', label: 'Replay course', primary: true },
      { id: 'next', label: 'Next course' },
      { id: 'exit', label: 'Exit to lobby' },
    ],
  },
  lose: {
    kind: 'lose',
    title: 'Out of balls',
    subtitle: 'The pond keeps what it catches.',
    score: 3800,
    metrics: [
      { label: 'Holes', value: '4/9' },
      { label: 'Putts', value: '19' },
      { label: 'Water', value: '6', emphasize: true },
    ],
    stars: 0,
    actions: [
      { id: 'replay', label: 'Try again', primary: true },
      { id: 'exit', label: 'Exit to lobby' },
    ],
  },
  complete: {
    kind: 'complete',
    title: 'Run finished',
    subtitle: 'Every lantern collected on the pond loop.',
    score: 58250,
    scoreLabel: 'Points',
    metrics: [
      { label: 'Laps', value: '3' },
      { label: 'Drifts', value: '24', emphasize: true },
      { label: 'Top speed', value: '212' },
    ],
    stars: 2,
    newBest: false,
    rank: { position: 4, of: 128 },
    actions: [
      { id: 'replay', label: 'Race again', primary: true },
      { id: 'exit', label: 'Exit to lobby' },
    ],
  },
};

function Section({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="dev-section" id={id}>
      <div className="dev-section__head">
        <h2>{title}</h2>
        {note && <p>{note}</p>}
      </div>
      {children}
    </section>
  );
}

/** A fake "rendered game" surface the HUD/overlay previews sit on. */
function CanvasTile({
  game,
  label,
  children,
  style,
}: {
  game: number;
  label: string;
  children: ReactNode;
  style?: Record<string, string>;
}) {
  const poster = FAKE_GAMES[game]?.posterUrl ?? '';
  return (
    <figure className="dev-tile">
      <div className="pf-hud-canvas" style={{ ...(style ?? {}), backgroundImage: `url(${poster})` }}>
        {children}
      </div>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

function LobbySection({ onSettings }: { onSettings: () => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryId | 'all'>('all');
  const [openGame, setOpenGame] = useState<string | null>(null);
  const filtered = FAKE_GAMES.filter(
    (game) =>
      (category === 'all' || game.category === category) &&
      (query.trim() === '' ||
        `${game.title} ${game.tagline} ${game.category}`.toLowerCase().includes(query.trim().toLowerCase()))
  );
  return (
    <Section id="top" title="Lobby" note="Header, hero, category chips, responsive card grid, footer.">
      <SiteHeader query={query} onQueryChange={setQuery} onSettings={onSettings} />
      <div className="dev-page">
        <HeroFeature meta={HERO_GAME} onPlay={() => setOpenGame(HERO_GAME.id)} />
        <div className="dev-lobby-row">
          <CategoryFilter categories={CATEGORIES} value={category} onChange={setCategory} />
          <SearchInput value={query} onChange={setQuery} />
        </div>
        <GameGrid
          games={filtered}
          onOpen={(game) => setOpenGame(game.id)}
          emptyMessage="Nothing matches — try another category."
        />
        {openGame && (
          <p className="dev-note">
            Opened <strong>{FAKE_GAMES.find((g) => g.id === openGame)?.title}</strong> — in the portal this
            routes to the game page.
          </p>
        )}
      </div>
      <SiteFooter />
    </Section>
  );
}

function GamePageSection({ onPlay }: { onPlay: () => void }) {
  return (
    <Section
      id="game"
      title="Game page"
      note="Screenshot gallery plus the detail panel with mode / player selection."
    >
      <div className="dev-gamepage">
        <div className="dev-gamepage__main">
          <ScreenshotGallery screenshots={DETAIL_GAME.screenshotUrls} alt={DETAIL_GAME.title} />
          <p className="dev-page-copy">{DETAIL_GAME.description}</p>
        </div>
        <GameDetailPanel meta={DETAIL_GAME} onPlay={onPlay} className="dev-gamepage__aside" />
      </div>
    </Section>
  );
}

function HudSection() {
  return (
    <Section
      id="hud"
      title="HUD states"
      note="Metrics / bars / score / combo / toasts / actions, plus banner and countdown."
    >
      <div className="dev-tiles dev-tiles--hud">
        <CanvasTile game={0} label="Full running HUD">
          <Hud
            state={{
              score: 12400,
              best: 15300,
              metrics: [
                { label: 'Time', value: '1:24' },
                { label: 'Par', value: '3' },
                { label: 'Wind', value: '→ 2' },
              ],
              bars: [
                { id: 'boost', label: 'Boost', value: 0.65, text: '65%' },
                { id: 'spin', label: 'Spin', value: 0.3, text: '30%' },
              ],
              combo: { value: 4, label: 'drift chain' },
              toasts: [
                { id: 't1', text: '+170 drift', kind: 'score' },
                { id: 't2', text: 'Lantern collected', kind: 'success' },
                { id: 't3', text: 'Water hazard', kind: 'warn' },
              ],
              actions: [
                { id: 'retry', label: 'Retry hole', variant: 'primary' },
                { id: 'drop', label: 'Drop ball', variant: 'ghost' },
                { id: 'cam', label: 'Camera', variant: 'ghost' },
              ],
            }}
            bindings={HUD_BINDINGS}
            onAction={(id) => console.log('hud action', id)}
          />
        </CanvasTile>

        <CanvasTile
          game={2}
          label="Banner moment"
          style={{ '--pf-game-accent': FAKE_GAMES[2]?.theme.accent ?? 'var(--pf-accent)' }}
        >
          <Hud
            state={{
              score: 8600,
              best: 9100,
              banner: 'Birdie!',
              metrics: [{ label: 'Hole', value: '4 / 9' }],
            }}
          />
        </CanvasTile>

        <CanvasTile game={4} label="Countdown (remaining 2.2 / 3)">
          <Countdown state={{ remaining: 2.2, total: 3 }} />
        </CanvasTile>

        <CanvasTile game={5} label="Hidden HUD (hide: true)">
          <Hud state={{ score: 10, hide: true }} />
          <div className="dev-tile-note">Nothing renders — cutscene or title card.</div>
        </CanvasTile>
      </div>
    </Section>
  );
}

function OverlaySection({
  settings,
  onSettingsChange,
}: {
  settings: UiSettings;
  onSettingsChange: (patch: Partial<UiSettings>) => void;
}) {
  const [touchLog, setTouchLog] = useState<string[]>([]);
  const virtual = {
    set: (action: string, down: boolean) => {
      setTouchLog((prev) => [...prev.slice(-3), `${action} ${down ? 'down' : 'up'}`]);
    },
    setAxis: (action: string, value: number) => {
      setTouchLog((prev) => [...prev.slice(-3), `${action} ${value.toFixed(2)}`]);
    },
  };

  return (
    <Section
      id="overlays"
      title="Overlays"
      note="Pause, results in all three tones, loading, error, touch controls, settings."
    >
      <div className="dev-tiles dev-tiles--overlays">
        <CanvasTile game={1} label="Pause menu">
          <PauseMenu
            onResume={() => console.log('resume')}
            onRestart={() => console.log('restart')}
            onSettings={() => console.log('open settings')}
            onExit={() => console.log('exit')}
          />
        </CanvasTile>
        <CanvasTile game={0} label="Results — win, 3 stars, new best">
          <ResultsScreen
            outcome={DEMO_OUTCOMES.win as Outcome}
            onAction={(id) => console.log('outcome', id)}
          />
        </CanvasTile>
        <CanvasTile
          game={1}
          label="Results — lose, 0 stars"
          style={{ '--pf-game-accent': FAKE_GAMES[1]?.theme.accent ?? 'var(--pf-accent)' }}
        >
          <ResultsScreen
            outcome={DEMO_OUTCOMES.lose as Outcome}
            onAction={(id) => console.log('outcome', id)}
          />
        </CanvasTile>
        <CanvasTile
          game={1}
          label="Results — complete, 2 stars, rank"
          style={{ '--pf-game-accent': FAKE_GAMES[1]?.theme.accent2 ?? 'var(--pf-accent-2)' }}
        >
          <ResultsScreen
            outcome={DEMO_OUTCOMES.complete as Outcome}
            onAction={(id) => console.log('outcome', id)}
          />
        </CanvasTile>
        <CanvasTile game={4} label="Loading screen">
          <LoadingScreen progress={DEMO_PROGRESS} title={FAKE_GAMES[4]?.title ?? 'Loading'} />
        </CanvasTile>
        <CanvasTile game={6} label="Error screen">
          <ErrorScreen
            message="Physics module failed to initialize: wasm streaming unavailable in this browser."
            onRetry={() => console.log('retry')}
            onExit={() => console.log('exit')}
          />
        </CanvasTile>
        <CanvasTile game={5} label="Touch controls (forced visible)">
          <TouchControls bindings={TOUCH_BINDINGS} virtual={virtual} />
          <div className="dev-touch-log">
            {touchLog.slice(-4).join('  ·  ') || 'Interact to see virtual input calls'}
          </div>
        </CanvasTile>
        <div className="dev-tile dev-tile--card">
          <SettingsPanel settings={settings} onChange={onSettingsChange} />
        </div>
      </div>
    </Section>
  );
}

function BaseSection() {
  const [checked, setChecked] = useState(true);
  const [slider, setSlider] = useState(0.4);
  const [segmented, setSegmented] = useState('b');
  return (
    <Section id="base" title="Base controls" note="Buttons, badges, inputs, progress, spinner, FPS chip.">
      <div className="dev-base">
        <div className="dev-card">
          <h3>Buttons</h3>
          <div className="dev-row">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
          </div>
          <div className="dev-row">
            <Button variant="primary" size="sm">
              Small
            </Button>
            <Button variant="primary" size="md">
              Medium
            </Button>
            <Button variant="primary" size="lg">
              Large
            </Button>
          </div>
          <div className="dev-row">
            <Button variant="primary" loading>
              Saving
            </Button>
            <Button variant="secondary" disabled>
              Disabled
            </Button>
            <IconButton label="Example icon button" variant="secondary">
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="m15 9-6 6m0-6 6 6" />
              </svg>
            </IconButton>
            <Spinner size="lg" />
          </div>
        </div>
        <div className="dev-card">
          <h3>Badges</h3>
          <div className="dev-row dev-row--wrap">
            <Badge>Classic</Badge>
            <Badge tone="accent">Flagship</Badge>
            <Badge tone="accent2">Ranked</Badge>
            <Badge tone="success">Passed</Badge>
            <Badge tone="warn">Beta</Badge>
            <Badge tone="danger">Failed</Badge>
            <Badge tone="info">Daily</Badge>
          </div>
          <div className="dev-row">
            <ProgressBar value={0.42} label="Loading" showPercent />
          </div>
          <div className="dev-row">
            <ProgressBar value={null} size="sm" />
          </div>
        </div>
        <div className="dev-card">
          <h3>Inputs</h3>
          <Toggle
            checked={checked}
            onChange={setChecked}
            label="Show ghosts"
            description="Replays of your best run."
          />
          <Toggle checked={!checked} onChange={(value) => setChecked(!value)} label="Second toggle" />
          <Slider
            label="Master volume"
            value={slider}
            onChange={setSlider}
            formatValue={(v) => `${Math.round(v * 100)}%`}
          />
          <SegmentedControl
            ariaLabel="Example segmented"
            options={[
              { value: 'a', label: 'High' },
              { value: 'b', label: 'Medium' },
              { value: 'c', label: 'Low' },
            ]}
            value={segmented}
            onChange={setSegmented}
          />
        </div>
        <div className="dev-card dev-card--canvas">
          <h3>FPS chip</h3>
          <div className="pf-hud-canvas pf-hud-canvas--short">
            <FpsMeter />
          </div>
        </div>
      </div>
    </Section>
  );
}

function App() {
  const [theme, setTheme] = useState<ThemePreference>('dark');
  const [settings, setSettings] = useState<UiSettings>(DEV_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  return (
    <ThemeProvider theme={theme}>
      <div className="dev-toolbar">
        <span className="dev-toolbar__brand">Polyforge UI preview</span>
        <SegmentedControl
          ariaLabel="Theme"
          size="sm"
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'auto', label: 'Auto' },
          ]}
          value={theme}
          onChange={(value) => setTheme(value as ThemePreference)}
        />
        <nav className="dev-toolbar__links">
          <a href="#top">Lobby</a>
          <a href="#game">Game</a>
          <a href="#hud">HUD</a>
          <a href="#overlays">Overlays</a>
          <a href="#base">Controls</a>
        </nav>
      </div>

      <LobbySection onSettings={() => setSettingsOpen(true)} />
      <GamePageSection onPlay={() => console.log('play')} />
      <HudSection />
      <OverlaySection
        settings={settings}
        onSettingsChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
      />
      <BaseSection />
      <SiteFooter />

      <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Settings">
        <SettingsPanel
          settings={settings}
          onChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
        />
      </Modal>
    </ThemeProvider>
  );
}

export { App };
