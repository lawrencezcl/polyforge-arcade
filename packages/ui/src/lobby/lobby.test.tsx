// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameMeta } from '@polyforge/game-sdk';
import { CategoryFilter } from './CategoryFilter';
import { GameCard } from './GameCard';
import { GameGrid } from './GameGrid';
import { GameDetailPanel } from './GameDetailPanel';
import { SearchInput } from './SearchInput';
import { ScreenshotGallery } from './ScreenshotGallery';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';

const GAME: GameMeta = {
  id: 'kart-koi',
  title: 'Kart Koi',
  tagline: 'Pond racing with drift-heavy karts.',
  description: 'Race around a moonlit koi pond.',
  howToPlay: ['Hold drift through corners', 'Release the boost on the exit kerb'],
  controls: [
    { device: 'keyboard', label: 'Arrows — steer' },
    { device: 'touch', label: 'Left stick — steer' },
  ],
  tips: ['The boost charges while drifting.'],
  category: 'action',
  tags: [],
  difficulty: 'hard',
  theme: { accent: '#ff8a5c', accent2: '#ffd9a0', surface: '#241a18' },
  modes: [
    { id: 'grand-prix', name: 'Grand prix', players: { min: 1, max: 4 }, leaderboard: true },
    { id: 'time-trial', name: 'Time trial', seeded: true },
  ],
  version: '1.0.0',
  status: 'flagship',
  devices: ['desktop'],
  orientation: 'landscape',
  posterUrl: 'poster.png',
  thumbnailUrl: 'thumb.png',
  screenshotUrls: ['shot-a.png', 'shot-b.png'],
};

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('GameCard', () => {
  it('renders title, tagline, category, difficulty and status badge', () => {
    render(<GameCard game={GAME} />);
    expect(screen.getByText('Kart Koi')).toBeInTheDocument();
    expect(screen.getByText('Pond racing with drift-heavy karts.')).toBeInTheDocument();
    expect(screen.getByText('Action')).toBeInTheDocument();
    expect(screen.getByText('Hard')).toBeInTheDocument();
    expect(screen.getByText('Flagship')).toBeInTheDocument();
  });

  it('is clickable and keyboard reachable, reporting the opened game', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<GameCard game={GAME} onOpen={onOpen} />);
    const card = screen.getByRole('button', { name: /Kart Koi/ });
    await user.click(card);
    expect(onOpen).toHaveBeenCalledWith(GAME);
    card.focus();
    await user.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('renders as a link when href is given', () => {
    render(<GameCard game={GAME} href="/game/kart-koi" />);
    expect(screen.getByRole('link', { name: /Kart Koi/ })).toHaveAttribute('href', '/game/kart-koi');
  });

  it('lazy-loads the poster image', () => {
    render(<GameCard game={GAME} />);
    expect(screen.getByRole('button', { name: /Kart Koi/ }).querySelector('img')).toHaveAttribute(
      'loading',
      'lazy'
    );
  });
});

describe('GameGrid', () => {
  it('renders one card per game', () => {
    render(<GameGrid games={[GAME, { ...GAME, id: 'second', title: 'Second' }]} />);
    expect(screen.getByRole('button', { name: /Kart Koi/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Second/ })).toBeInTheDocument();
  });

  it('shows the empty message when there are no games', () => {
    render(<GameGrid games={[]} emptyMessage="Nothing here yet" />);
    expect(screen.getByText('Nothing here yet')).toBeInTheDocument();
  });
});

describe('CategoryFilter', () => {
  const categories = [
    { id: 'all' as const, label: 'All games', count: 8 },
    { id: 'puzzle' as const, label: 'Puzzle', count: 2 },
  ];

  it('marks the active chip and reports changes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<CategoryFilter categories={categories} value="all" onChange={onChange} />);
    expect(screen.getByRole('button', { name: /All games/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: /Puzzle/ }));
    expect(onChange).toHaveBeenCalledWith('puzzle');
  });

  it('shows counts', () => {
    render(<CategoryFilter categories={categories} value="all" onChange={() => undefined} />);
    expect(screen.getByText('8')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });
});

describe('SearchInput', () => {
  it('types a query, submits on Enter and clears', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    const { rerender } = render(<SearchInput value="" onChange={onChange} onSubmit={onSubmit} />);
    const input = screen.getByLabelText('Search games');
    await user.type(input, 'koi');
    expect(onChange).toHaveBeenLastCalledWith('i');
    rerender(<SearchInput value="koi" onChange={onChange} onSubmit={onSubmit} />);
    await user.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledWith('koi');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onChange).toHaveBeenLastCalledWith('');
  });
});

describe('GameDetailPanel', () => {
  it('renders badges, description, steps, controls and tips', () => {
    render(<GameDetailPanel meta={GAME} />);
    expect(screen.getByRole('heading', { name: 'Kart Koi' })).toBeInTheDocument();
    expect(screen.getByText('Race around a moonlit koi pond.')).toBeInTheDocument();
    expect(screen.getByText('Hold drift through corners')).toBeInTheDocument();
    expect(screen.getByText('Arrows — steer')).toBeInTheDocument();
    expect(screen.getByText('The boost charges while drifting.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Play/ })).toBeInTheDocument();
  });

  it('selects modes and reports them on play', async () => {
    const user = userEvent.setup();
    const onPlay = vi.fn();
    render(<GameDetailPanel meta={GAME} onPlay={onPlay} />);
    await user.click(screen.getByRole('radio', { name: /Time trial/ }));
    await user.click(screen.getByRole('button', { name: /Play/ }));
    expect(onPlay).toHaveBeenCalledWith({ mode: 'time-trial', players: 1 });
  });

  it('offers player counts within the selected mode range', async () => {
    const user = userEvent.setup();
    const onPlay = vi.fn();
    render(<GameDetailPanel meta={GAME} onPlay={onPlay} />);
    await user.click(screen.getByRole('radio', { name: '3P' }));
    await user.click(screen.getByRole('button', { name: /Play/ }));
    expect(onPlay).toHaveBeenCalledWith({ mode: 'grand-prix', players: 3 });
  });
});

describe('ScreenshotGallery', () => {
  it('shows the first screenshot and switches on thumb click', async () => {
    const user = userEvent.setup();
    render(<ScreenshotGallery screenshots={GAME.screenshotUrls} alt="Kart Koi" />);
    expect(screen.getByAltText('Kart Koi screenshot 1 of 2')).toHaveAttribute('src', 'shot-a.png');
    await user.click(screen.getByRole('button', { name: 'Screenshot 2' }));
    expect(screen.getByAltText('Kart Koi screenshot 2 of 2')).toHaveAttribute('src', 'shot-b.png');
  });

  it('renders nothing without screenshots', () => {
    const { container } = render(<ScreenshotGallery screenshots={[]} alt="X" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('SiteHeader / SiteFooter', () => {
  it('renders brand, search and settings entry', async () => {
    const user = userEvent.setup();
    const onSettings = vi.fn();
    render(<SiteHeader query="" onQueryChange={() => undefined} onSettings={onSettings} />);
    expect(screen.getByText(/Polyforge/)).toBeInTheDocument();
    expect(screen.getByLabelText('Search games')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(onSettings).toHaveBeenCalledOnce();
  });

  it('renders footer columns and legal line', () => {
    render(<SiteFooter />);
    expect(screen.getByText('All games')).toBeInTheDocument();
    expect(screen.getByText(/© 2026 Polyforge Arcade/)).toBeInTheDocument();
  });
});
