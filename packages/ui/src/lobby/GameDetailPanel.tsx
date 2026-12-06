import { useMemo, useState } from 'react';
import type { GameMeta, StartOptions } from '@polyforge/game-sdk';
import { Play } from 'lucide-react';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { SegmentedControl } from '../components/SegmentedControl';
import { CATEGORY_LABELS, DIFFICULTY_LABELS, STATUS_LABELS } from './types';
import './lobby.css';

const DEVICE_LABELS: Record<string, string> = {
  keyboard: 'Keyboard',
  mouse: 'Mouse',
  touch: 'Touch',
  gamepad: 'Gamepad',
};

export interface GameDetailPanelProps {
  meta: GameMeta;
  /** Called with the chosen mode and player count when Play is pressed. */
  onPlay?: (options: StartOptions) => void;
  playLabel?: string;
  className?: string;
}

/**
 * Game page sidebar: pitch, mode and player selection, how-to-play steps and
 * control hints. The panel is scoped to the game's own theme colors.
 */
export function GameDetailPanel({ meta, onPlay, playLabel = 'Play', className }: GameDetailPanelProps) {
  const [modeId, setModeId] = useState(() => meta.modes[0]?.id ?? '');
  const mode = useMemo(() => meta.modes.find((candidate) => candidate.id === modeId), [meta.modes, modeId]);
  const playerRange = mode?.players;
  const [players, setPlayers] = useState(() => playerRange?.min ?? 1);
  const effectivePlayers = Math.min(Math.max(players, playerRange?.min ?? 1), playerRange?.max ?? 1);

  const playerOptions =
    playerRange && playerRange.max > playerRange.min
      ? Array.from({ length: playerRange.max - playerRange.min + 1 }, (_, i) => {
          const count = playerRange.min + i;
          return { value: String(count), label: `${count}P` };
        })
      : [];

  const themeStyle: Record<string, string> = {
    '--pf-game-accent': meta.theme?.accent ?? 'var(--pf-accent)',
    '--pf-game-accent-2': meta.theme?.accent2 ?? 'var(--pf-accent-2)',
    '--pf-game-surface': meta.theme?.surface ?? 'var(--pf-bg-elev)',
  };

  const controlsByDevice = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const hint of meta.controls) {
      const list = groups.get(hint.device) ?? [];
      list.push(hint.label);
      groups.set(hint.device, list);
    }
    return [...groups.entries()];
  }, [meta.controls]);

  return (
    <aside className={`pf-detail${className ? ` ${className}` : ''}`} style={themeStyle} aria-label={`${meta.title} details`}>
      <p className="pf-detail__badges">
        <Badge tone="accent" size="sm">
          {CATEGORY_LABELS[meta.category]}
        </Badge>
        <Badge tone={meta.status === 'flagship' ? 'accent2' : 'neutral'} size="sm">
          {STATUS_LABELS[meta.status]}
        </Badge>
        <Badge tone="neutral" size="sm">
          {DIFFICULTY_LABELS[meta.difficulty]}
        </Badge>
      </p>
      <h1 className="pf-detail__title">{meta.title}</h1>
      <p className="pf-detail__tagline">{meta.tagline}</p>
      <Button
        variant="primary"
        size="lg"
        className="pf-detail__play"
        onClick={() =>
          onPlay?.({
            mode: modeId || undefined,
            players: effectivePlayers,
          })
        }
      >
        <Play aria-hidden="true" />
        {playLabel}
      </Button>

      {meta.modes.length > 0 && (
        <section className="pf-detail__section" aria-label="Modes">
          <h2 className="pf-eyebrow">Modes</h2>
          <div className="pf-detail__modes" role="radiogroup" aria-label="Game mode">
            {meta.modes.map((candidate) => {
              const active = candidate.id === modeId;
              return (
                <button
                  key={candidate.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  className={`pf-mode${active ? ' pf-mode--active' : ''}`}
                  onClick={() => {
                    setModeId(candidate.id);
                    const range = candidate.players;
                    setPlayers(range?.min ?? 1);
                  }}
                >
                  <span className="pf-mode__name">{candidate.name}</span>
                  {candidate.description && <span className="pf-mode__description">{candidate.description}</span>}
                  <span className="pf-mode__meta">
                    {candidate.players && candidate.players.max > 1 && (
                      <span>
                        {candidate.players.min === candidate.players.max
                          ? `${candidate.players.min} player`
                          : `${candidate.players.min}–${candidate.players.max} players`}
                      </span>
                    )}
                    {candidate.seeded && <span className="pf-mode__tag">Daily</span>}
                    {candidate.leaderboard && <span className="pf-mode__tag">Ranked</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {playerOptions.length > 0 && mode && (
        <section className="pf-detail__section" aria-label="Players">
          <h2 className="pf-eyebrow">Players</h2>
          <SegmentedControl
            options={playerOptions}
            value={String(effectivePlayers)}
            onChange={(value) => setPlayers(Number(value))}
            ariaLabel={`Players for ${mode.name}`}
            size="sm"
          />
        </section>
      )}

      {meta.howToPlay.length > 0 && (
        <section className="pf-detail__section" aria-label="How to play">
          <h2 className="pf-eyebrow">How to play</h2>
          <ol className="pf-detail__steps">
            {meta.howToPlay.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </section>
      )}

      {controlsByDevice.length > 0 && (
        <section className="pf-detail__section" aria-label="Controls">
          <h2 className="pf-eyebrow">Controls</h2>
          <dl className="pf-detail__controls">
            {controlsByDevice.map(([device, labels]) => (
              <div key={device} className="pf-detail__control-row">
                <dt>{DEVICE_LABELS[device] ?? device}</dt>
                <dd>
                  {labels.map((label, index) => (
                    <kbd key={index} className="pf-kbd">
                      {label}
                    </kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {meta.tips && meta.tips.length > 0 && (
        <section className="pf-detail__section" aria-label="Tips">
          <h2 className="pf-eyebrow">Tips</h2>
          <ul className="pf-detail__tips">
            {meta.tips.map((tip, index) => (
              <li key={index}>{tip}</li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
