import { useState } from 'react';
import type { GameMeta, HudSnapshot } from '../games/types';

interface GameHudProps {
  game: GameMeta;
  snapshot: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
  onBackToArcade: () => void;
  onSelectTool: (toolId: string) => void;
  onTriggerAction: (actionId: string) => void;
  onVirtualKey: (code: string, down: boolean) => void;
}

export function GameHud({
  game,
  snapshot,
  muted,
  onToggleMute,
  onPause,
  onRestart,
  onBackToArcade,
  onSelectTool,
  onTriggerAction,
  onVirtualKey,
}: GameHudProps) {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const hasDock = (snapshot.tools && snapshot.tools.length > 0) || (snapshot.actions && snapshot.actions.length > 0);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4 md:p-6">
      {/* Top Row: Left Readout Cluster + Right Utility Icon Buttons */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        {/* Top-Left Metrics Cluster */}
        <div
          className="px-2.5 sm:px-4 py-1.5 sm:py-2.5 rounded-lg border border-white/10 min-w-0"
          style={{ backgroundColor: 'rgba(11, 15, 23, 0.82)' }}
        >
          <div className="flex items-baseline gap-3 sm:gap-5">
            <div>
              <div className="text-[10px] sm:text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                {snapshot.primaryLabel}
              </div>
              <div
                className="font-display text-xl sm:text-2xl md:text-3xl font-bold font-mono-num hud-stroke leading-tight"
                style={{ color: game.accentHex }}
                data-testid="hud-primary"
              >
                {snapshot.primaryValue}
              </div>
            </div>

            <div>
              <div className="text-[10px] sm:text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                {snapshot.secondaryLabel}
              </div>
              <div className="font-display text-base sm:text-lg md:text-xl font-bold text-white font-mono-num leading-tight">
                {snapshot.secondaryValue}
              </div>
            </div>

            {snapshot.tertiaryLabel && (
              <div className="hidden sm:block">
                <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  {snapshot.tertiaryLabel}
                </div>
                <div className="font-display text-lg md:text-xl font-bold text-slate-200 font-mono-num leading-tight">
                  {snapshot.tertiaryValue}
                </div>
              </div>
            )}
          </div>

          {/* Optional Vitality / Oxygen / Nitro Bars with Code-Authored SVG Icons */}
          {(snapshot.healthPct !== undefined || snapshot.energyPct !== undefined) && (
            <div className="mt-1.5 sm:mt-2 flex flex-col gap-1.5 min-w-[140px] sm:min-w-[190px]">
              {snapshot.healthPct !== undefined && (
                <div className="flex items-center gap-2">
                  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
                    <path
                      d="M12 21s-7-4.5-9-9.2C1.4 8 3.8 4 7.5 4c2 0 3.7 1 4.5 2.4C12.8 5 14.5 4 16.5 4 20.2 4 22.6 8 21 11.8 19 16.5 12 21 12 21z"
                      fill="#10B981"
                      stroke="#020617"
                      strokeWidth="2"
                    />
                  </svg>
                  <div className="flex-1 h-2 bg-slate-800 rounded-sm overflow-hidden border border-slate-700">
                    <div
                      className="h-full bg-emerald-400 transition-transform origin-left"
                      style={{ width: `${Math.max(0, Math.min(100, snapshot.healthPct))}%` }}
                    />
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-300 w-8 text-right">
                    {snapshot.healthPct}%
                  </span>
                </div>
              )}

              {snapshot.energyPct !== undefined && (
                <div className="flex items-center gap-2">
                  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
                    <polygon
                      points="13,2 4,14 11,14 10,22 20,10 13,10"
                      fill="#38BDF8"
                      stroke="#020617"
                      strokeWidth="2"
                    />
                  </svg>
                  <div className="flex-1 h-2 bg-slate-800 rounded-sm overflow-hidden border border-slate-700">
                    <div
                      className="h-full bg-sky-400 transition-transform origin-left"
                      style={{ width: `${Math.max(0, Math.min(100, snapshot.energyPct))}%` }}
                    />
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-300 w-8 text-right">
                    {snapshot.energyPct}%
                  </span>
                </div>
              )}
            </div>
          )}

          {snapshot.statusBanner && (
            <div className="hidden sm:block mt-1.5 text-xs text-slate-300 font-medium truncate max-w-[260px]">
              {snapshot.statusBanner}
            </div>
          )}
        </div>

        {/* Top-Right Compact Utility Icon Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
            title="Mute (M)"
            className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg border border-slate-700/80 text-slate-200 hover:border-slate-500 cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 15, 23, 0.84)' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fillOpacity="0.2" />
              {muted ? (
                <path d="M23 9l-6 6M17 9l6 6" />
              ) : (
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" />
              )}
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            aria-label="Restart game (R)"
            title="Restart (R)"
            className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg border border-slate-700/80 text-slate-200 hover:border-slate-500 cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 15, 23, 0.84)' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game (P)"
            title="Pause (P)"
            className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg border border-slate-700/80 text-slate-200 hover:border-slate-500 cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 15, 23, 0.84)' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onBackToArcade();
            }}
            aria-label="All Games"
            title="All Games"
            className="px-2 sm:px-3 h-8 sm:h-10 flex items-center justify-center rounded-lg border border-slate-700/80 text-[11px] sm:text-xs font-semibold text-slate-200 hover:border-slate-500 whitespace-nowrap cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 15, 23, 0.84)' }}
          >
            Games
          </button>
        </div>
      </div>

      {/* Bottom Area: Touch Controls (mobile) + Unified Bottom Tool/Action Dock */}
      <div className="flex flex-col items-center gap-2">
        {/* Touch D-Pad for Mobile Action Games */}
        {game.hasDirectionalPad && (
          <div className="md:hidden w-full flex items-end justify-between gap-2 pb-1">
            <div className="pointer-events-auto grid grid-cols-3 gap-1.5">
              <div />
              <button
                type="button"
                aria-label="Move Forward"
                onPointerDown={() => onVirtualKey('KeyW', true)}
                onPointerUp={() => onVirtualKey('KeyW', false)}
                onPointerLeave={() => onVirtualKey('KeyW', false)}
                className="w-11 h-11 rounded-lg border border-slate-700 text-white text-xs font-bold"
                style={{ backgroundColor: 'rgba(15, 23, 42, 0.82)' }}
              >
                W
              </button>
              <div />
              <button
                type="button"
                aria-label="Move Left"
                onPointerDown={() => onVirtualKey('KeyA', true)}
                onPointerUp={() => onVirtualKey('KeyA', false)}
                onPointerLeave={() => onVirtualKey('KeyA', false)}
                className="w-11 h-11 rounded-lg border border-slate-700 text-white text-xs font-bold"
                style={{ backgroundColor: 'rgba(15, 23, 42, 0.82)' }}
              >
                A
              </button>
              <button
                type="button"
                aria-label="Move Back"
                onPointerDown={() => onVirtualKey('KeyS', true)}
                onPointerUp={() => onVirtualKey('KeyS', false)}
                onPointerLeave={() => onVirtualKey('KeyS', false)}
                className="w-11 h-11 rounded-lg border border-slate-700 text-white text-xs font-bold"
                style={{ backgroundColor: 'rgba(15, 23, 42, 0.82)' }}
              >
                S
              </button>
              <button
                type="button"
                aria-label="Move Right"
                onPointerDown={() => onVirtualKey('KeyD', true)}
                onPointerUp={() => onVirtualKey('KeyD', false)}
                onPointerLeave={() => onVirtualKey('KeyD', false)}
                className="w-11 h-11 rounded-lg border border-slate-700 text-white text-xs font-bold"
                style={{ backgroundColor: 'rgba(15, 23, 42, 0.82)' }}
              >
                D
              </button>
            </div>

            <button
              type="button"
              aria-label="Action"
              onPointerDown={() => onVirtualKey('Space', true)}
              onPointerUp={() => onVirtualKey('Space', false)}
              onPointerLeave={() => onVirtualKey('Space', false)}
              style={{ backgroundColor: game.accentHex }}
              className="pointer-events-auto px-5 h-12 rounded-lg font-display font-bold text-xs text-slate-950"
            >
              ACTION
            </button>
          </div>
        )}

        {/* Collapsible Unified Bottom Control Dock */}
        {hasDock && (
          <div className="pointer-events-auto flex flex-col items-center max-w-[94vw]">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                setDockCollapsed((v) => !v);
              }}
              className="px-3 py-1 text-[11px] font-medium text-slate-300 border border-b-0 border-slate-700/80 rounded-t-md hover:text-white cursor-pointer"
              style={{ backgroundColor: 'rgba(11, 15, 23, 0.86)' }}
            >
              {dockCollapsed ? '▴ Show Controls' : '▾ Hide Controls'}
            </button>

            {!dockCollapsed && (
              <div
                className="flex flex-wrap items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-slate-700/80 shadow-xl"
                style={{ backgroundColor: 'rgba(11, 15, 23, 0.88)' }}
              >
                {snapshot.tools?.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    tabIndex={-1}
                    disabled={tool.disabled}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectTool(tool.id);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-left border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      tool.active
                        ? 'bg-slate-800 text-white border-white/50'
                        : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-600'
                    }`}
                    style={tool.active ? { borderColor: game.accentHex } : undefined}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <span className="font-mono-num text-[10px] opacity-70">[{tool.keyHint}]</span>
                      <span>{tool.label}</span>
                      <span className="font-mono-num text-[11px]" style={{ color: game.accentHex }}>
                        {tool.badgeText}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">{tool.roleHint}</div>
                  </button>
                ))}

                {snapshot.actions?.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    tabIndex={-1}
                    disabled={act.disabled}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onTriggerAction(act.id);
                    }}
                    style={act.primary ? { backgroundColor: game.accentHex } : undefined}
                    className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      act.primary
                        ? 'text-slate-950 hover:brightness-110'
                        : 'bg-slate-800 text-slate-100 border border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    {act.label}
                    {act.keyHint ? ` [${act.keyHint}]` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
