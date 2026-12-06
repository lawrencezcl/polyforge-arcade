import type { HudAction, HudBar, HudMetric, HudToast } from '@polyforge/game-sdk';
import type { HudProps } from './types';
import { keyHintForAction } from './keys';
import './game.css';

const MAX_METRICS = 3;

const TOAST_KIND_CLASS: Record<NonNullable<HudToast['kind']>, string> = {
  info: 'pf-hud-toast--info',
  success: 'pf-hud-toast--success',
  warn: 'pf-hud-toast--warn',
  score: 'pf-hud-toast--score',
};

const ACTION_VARIANT_CLASS: Record<NonNullable<HudAction['variant']>, string> = {
  primary: 'pf-hud-action--primary',
  ghost: 'pf-hud-action--ghost',
  danger: 'pf-hud-action--danger',
};

function MetricChip({ metric }: { metric: HudMetric }) {
  return (
    <div className="pf-hud-metric" style={metric.color ? { color: metric.color } : undefined}>
      <span className="pf-hud-metric__label">{metric.label}</span>
      <span className="pf-hud-metric__value pf-num">{metric.value}</span>
    </div>
  );
}

function BarRow({ bar }: { bar: HudBar }) {
  const clamped = Math.min(1, Math.max(0, bar.value));
  return (
    <div className="pf-hud-bar">
      {bar.label && <span className="pf-hud-bar__label">{bar.label}</span>}
      <div className="pf-hud-bar__track">
        <div
          className="pf-hud-bar__fill"
          style={{ transform: `scaleX(${clamped})`, ...(bar.color ? { background: bar.color } : null) }}
        />
      </div>
      {bar.text && <span className="pf-hud-bar__text pf-num">{bar.text}</span>}
    </div>
  );
}

function ToastChip({ toast }: { toast: HudToast }) {
  return (
    <div className={`pf-hud-toast${toast.kind ? ` ${TOAST_KIND_CLASS[toast.kind]}` : ''}`}>{toast.text}</div>
  );
}

function ActionButton({
  action,
  bindings,
  onAction,
}: {
  action: HudAction;
  bindings?: HudProps['bindings'];
  onAction?: (id: string) => void;
}) {
  const hint = action.key ?? keyHintForAction(bindings, action.id);
  return (
    <button
      type="button"
      className={`pf-hud-action${action.variant ? ` ${ACTION_VARIANT_CLASS[action.variant]}` : ''}`}
      onClick={() => onAction?.(action.id)}
    >
      <span>{action.label}</span>
      {hint && <kbd className="pf-kbd pf-hud-action__key">{hint}</kbd>}
    </button>
  );
}

/**
 * Declarative HUD: renders a `HudState` snapshot. Layout — metrics and bars
 * top-left, score/best top-right, combo top-center, banner mid-screen,
 * toasts under it, contextual actions bottom-center. Everything is
 * pointer-transparent except the action buttons.
 */
export function Hud({ state, onAction, bindings }: HudProps) {
  if (state.hide) return null;
  const metrics = state.metrics?.slice(0, MAX_METRICS) ?? [];
  const toasts = state.toasts ?? [];
  const actions = state.actions ?? [];
  const bars = state.bars ?? [];
  return (
    <div className="pf-hud">
      <div className="pf-hud__top-left">
        {metrics.length > 0 && (
          <div className="pf-hud__metrics">
            {metrics.map((metric, index) => (
              <MetricChip key={`${metric.label}-${index}`} metric={metric} />
            ))}
          </div>
        )}
        {bars.length > 0 && (
          <div className="pf-hud__bars">
            {bars.map((bar) => (
              <BarRow key={bar.id} bar={bar} />
            ))}
          </div>
        )}
      </div>

      {(state.score !== undefined || state.best !== undefined) && (
        <div className="pf-hud__top-right">
          {state.score !== undefined && (
            <div className="pf-hud-score">
              <span className="pf-hud-score__label">Score</span>
              <span className="pf-hud-score__value pf-num">{state.score.toLocaleString()}</span>
            </div>
          )}
          {state.best !== undefined && (
            <div className="pf-hud-best">
              <span className="pf-hud-best__label">{state.bestLabel ?? 'Best'}</span>
              <span className="pf-hud-best__value pf-num">{state.best.toLocaleString()}</span>
            </div>
          )}
        </div>
      )}

      {state.combo != null && state.combo.value > 0 && (
        <div className="pf-hud__combo" key={state.combo.value}>
          <span className="pf-hud-combo__value pf-num">×{state.combo.value}</span>
          {state.combo.label && <span className="pf-hud-combo__label">{state.combo.label}</span>}
        </div>
      )}

      {state.banner && (
        <div className="pf-hud__banner" key={state.banner}>
          {state.banner}
        </div>
      )}

      {toasts.length > 0 && (
        <div className="pf-hud__toasts" role="status" aria-live="polite">
          {toasts.map((toast) => (
            <ToastChip key={toast.id} toast={toast} />
          ))}
        </div>
      )}

      {actions.length > 0 && (
        <div className="pf-hud__actions">
          {actions.map((action) => (
            <ActionButton key={action.id} action={action} bindings={bindings} onAction={onAction} />
          ))}
        </div>
      )}
    </div>
  );
}
