// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hud } from './Hud';
import { Countdown } from './Countdown';
import { ResultsScreen } from './ResultsScreen';
import type { HudState, Outcome } from '@polyforge/game-sdk';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('Hud', () => {
  const fullState: HudState = {
    score: 12400,
    best: 15300,
    bestLabel: 'Course best',
    metrics: [
      { label: 'Time', value: '1:24' },
      { label: 'Par', value: '3' },
      { label: 'Wind', value: '→ 2' },
      { label: 'Hidden', value: 'no' },
    ],
    bars: [{ id: 'boost', label: 'Boost', value: 0.65, text: '65%' }],
    combo: { value: 4, label: 'drift chain' },
    banner: 'Birdie!',
    toasts: [{ id: 't1', text: 'Lantern collected', kind: 'success' }],
    actions: [
      { id: 'retry', label: 'Retry hole', variant: 'primary' },
      { id: 'cam', label: 'Camera' },
    ],
  };

  it('renders score, best with its label, and at most three metrics', () => {
    render(<Hud state={fullState} />);
    expect(screen.getByText('12,400')).toBeInTheDocument();
    expect(screen.getByText('Course best')).toBeInTheDocument();
    expect(screen.getByText('15,300')).toBeInTheDocument();
    expect(screen.getByText('Time')).toBeInTheDocument();
    expect(screen.getByText('Par')).toBeInTheDocument();
    expect(screen.getByText('Wind')).toBeInTheDocument();
    expect(screen.queryByText('Hidden')).not.toBeInTheDocument();
  });

  it('renders bars with value and text', () => {
    render(<Hud state={fullState} />);
    expect(screen.getByText('Boost')).toBeInTheDocument();
    expect(screen.getByText('65%')).toBeInTheDocument();
  });

  it('renders combo and banner', () => {
    render(<Hud state={fullState} />);
    expect(screen.getByText('×4')).toBeInTheDocument();
    expect(screen.getByText('drift chain')).toBeInTheDocument();
    expect(screen.getByText('Birdie!')).toBeInTheDocument();
  });

  it('exposes toasts in an aria-live polite region', () => {
    render(<Hud state={fullState} />);
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveTextContent('Lantern collected');
  });

  it('infers key hints from bindings and lets actions override them', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    const bindings = { retry: { keys: ['KeyR'] }, cam: { keys: ['KeyC'] } };
    render(
      <Hud
        state={{
          actions: [
            { id: 'retry', label: 'Retry hole' },
            { id: 'cam', label: 'Camera', key: 'Tab' },
          ],
        }}
        bindings={bindings}
        onAction={onAction}
      />
    );
    expect(screen.getByText('R')).toBeInTheDocument();
    expect(screen.getByText('Tab')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Retry hole/ }));
    expect(onAction).toHaveBeenCalledWith('retry');
  });

  it('hides everything when hide is set', () => {
    render(<Hud state={{ score: 10, hide: true }} />);
    expect(screen.queryByText('10')).not.toBeInTheDocument();
    expect(document.querySelector('.pf-hud')).toBeNull();
  });

  it('renders nothing meaningful with an empty state', () => {
    const { container } = render(<Hud state={{}} />);
    expect(container.querySelector('.pf-hud')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('Countdown', () => {
  it('renders nothing for a null state', () => {
    const { container } = render(<Countdown state={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when total is 0 (countdown disabled)', () => {
    const { container } = render(<Countdown state={{ remaining: 2, total: 0 }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the ceiling of the remaining time', () => {
    const { rerender } = render(<Countdown state={{ remaining: 2.9, total: 3 }} />);
    expect(screen.getByText('3')).toBeInTheDocument();
    rerender(<Countdown state={{ remaining: 2.0, total: 3 }} />);
    expect(screen.getByText('2')).toBeInTheDocument();
    rerender(<Countdown state={{ remaining: 0.4, total: 3 }} />);
    expect(screen.getByText('1')).toBeInTheDocument();
  });

  it('shows GO when remaining reaches zero', () => {
    render(<Countdown state={{ remaining: 0, total: 3 }} />);
    expect(screen.getByText('GO')).toBeInTheDocument();
  });
});

describe('ResultsScreen', () => {
  const base: Outcome = {
    kind: 'win',
    title: 'Course cleared',
    subtitle: 'Two under par.',
    score: 12400,
    scoreLabel: 'Points',
    metrics: [
      { label: 'Putts', value: '31' },
      { label: 'Fairways', value: '7/9', emphasize: true },
    ],
    stars: 3,
    newBest: true,
    rank: { position: 4, of: 128 },
    actions: [
      { id: 'replay', label: 'Replay', primary: true },
      { id: 'share', label: 'Share clip' },
      { id: 'exit', label: 'Exit' },
    ],
  };

  it('renders title, subtitle, score with its label', () => {
    render(<ResultsScreen outcome={base} onAction={() => undefined} />);
    expect(screen.getByText('Course cleared')).toBeInTheDocument();
    expect(screen.getByText('Two under par.')).toBeInTheDocument();
    expect(screen.getByText('12,400')).toBeInTheDocument();
    expect(screen.getByText('Points')).toBeInTheDocument();
  });

  it('renders the right number of stars and marks filled ones', () => {
    const { container } = render(<ResultsScreen outcome={base} onAction={() => undefined} />);
    const stars = container.querySelectorAll('.pf-results__star');
    expect(stars).toHaveLength(3);
    expect(container.querySelectorAll('.pf-results__star--on')).toHaveLength(3);
  });

  it('renders zero stars without filled ones', () => {
    const { container } = render(
      <ResultsScreen outcome={{ ...base, stars: 0 }} onAction={() => undefined} />
    );
    expect(container.querySelectorAll('.pf-results__star')).toHaveLength(3);
    expect(container.querySelectorAll('.pf-results__star--on')).toHaveLength(0);
  });

  it('shows new-best badge and rank', () => {
    render(<ResultsScreen outcome={base} onAction={() => undefined} />);
    expect(screen.getByText(/New best/)).toBeInTheDocument();
    expect(screen.getByText(/Rank 4 of 128/)).toBeInTheDocument();
  });

  it('routes every action id through onAction, including replay and exit', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(<ResultsScreen outcome={base} onAction={onAction} />);
    await user.click(screen.getByRole('button', { name: 'Replay' }));
    await user.click(screen.getByRole('button', { name: 'Share clip' }));
    await user.click(screen.getByRole('button', { name: 'Exit' }));
    expect(onAction.mock.calls.map((call) => call[0])).toEqual(['replay', 'share', 'exit']);
  });

  it('defaults to replay and exit actions when none are given', () => {
    const outcome: Outcome = { kind: 'lose', title: 'Out of balls', score: 3800 };
    render(<ResultsScreen outcome={outcome} onAction={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Replay' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exit to lobby' })).toBeInTheDocument();
  });

  it('uses kind-specific eyebrows', () => {
    const { rerender } = render(
      <ResultsScreen outcome={{ ...base, kind: 'win' }} onAction={() => undefined} />
    );
    expect(screen.getByText('Victory')).toBeInTheDocument();
    rerender(<ResultsScreen outcome={{ ...base, kind: 'lose' }} onAction={() => undefined} />);
    expect(screen.getByText('Run over')).toBeInTheDocument();
    rerender(<ResultsScreen outcome={{ ...base, kind: 'complete' }} onAction={() => undefined} />);
    expect(screen.getByText('Course complete')).toBeInTheDocument();
  });
});
