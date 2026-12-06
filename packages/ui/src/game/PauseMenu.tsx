import { Pause, Play, RotateCcw, Settings, LogOut } from 'lucide-react';
import type { PauseMenuProps } from './types';
import { Button } from '../components/Button';
import './game.css';

/**
 * Pause overlay: resume / restart / settings / exit. Shown by GameHost while
 * the runtime phase is `paused`.
 */
export function PauseMenu({ onResume, onRestart, onSettings, onExit }: PauseMenuProps) {
  return (
    <div className="pf-overlay pf-overlay--pause">
      <div className="pf-pause" role="dialog" aria-modal="true" aria-label="Paused">
        <div className="pf-pause__badge" aria-hidden="true">
          <Pause />
        </div>
        <h2 className="pf-pause__title">Paused</h2>
        <p className="pf-pause__hint">Take a breath — the course will wait.</p>
        <div className="pf-pause__actions">
          <Button variant="primary" size="lg" onClick={onResume} autoFocus>
            <Play aria-hidden="true" /> Resume
          </Button>
          <Button variant="secondary" size="md" onClick={onRestart}>
            <RotateCcw aria-hidden="true" /> Restart
          </Button>
          {onSettings && (
            <Button variant="secondary" size="md" onClick={onSettings}>
              <Settings aria-hidden="true" /> Settings
            </Button>
          )}
          <Button variant="ghost" size="md" onClick={onExit}>
            <LogOut aria-hidden="true" /> Exit to lobby
          </Button>
        </div>
        <p className="pf-pause__keys">
          <kbd className="pf-kbd">Esc</kbd> resume
        </p>
      </div>
    </div>
  );
}
