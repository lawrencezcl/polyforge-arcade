import type { ReactNode } from 'react';
import { Gauge, Volume2, Sparkles, Activity } from 'lucide-react';
import type { SettingsPanelProps, UiSettings } from './types';
import { DEFAULT_UI_SETTINGS } from './types';
import { SegmentedControl } from '../components/SegmentedControl';
import { Slider } from '../components/Slider';
import { Toggle } from '../components/Toggle';
import './game.css';

const QUALITY_OPTIONS = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
  { value: 'auto', label: 'Auto' },
];

const MOTION_OPTIONS = [
  { value: 'system', label: 'System' },
  { value: 'on', label: 'Reduced' },
  { value: 'off', label: 'Full' },
];

const percent = (value: number): string => `${Math.round(value * 100)}%`;

function SettingsSection({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="pf-settings__section">
      <h3 className="pf-settings__heading">
        <span className="pf-settings__icon" aria-hidden="true">
          {icon}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * Runtime settings editor: quality tier, three volume buses with mute,
 * reduced-motion (follow system / on / off) and the FPS readout. Stateless —
 * the caller owns persistence and passes `settings` plus `onChange(patch)`.
 */
export function SettingsPanel({ settings, onChange }: SettingsPanelProps) {
  const motionValue = settings.reducedMotion === null ? 'system' : settings.reducedMotion ? 'on' : 'off';
  const apply = (patch: Partial<UiSettings>): void => onChange(patch);

  return (
    <div className="pf-settings">
      <SettingsSection icon={<Gauge size={16} />} title="Graphics">
        <SegmentedControl
          options={QUALITY_OPTIONS}
          value={settings.quality}
          onChange={(quality) => apply({ quality: quality as UiSettings['quality'] })}
          ariaLabel="Graphics quality"
          size="md"
        />
        <p className="pf-settings__hint">
          Auto picks a tier from the device; games scale particles and shadows to match.
        </p>
      </SettingsSection>

      <SettingsSection icon={<Volume2 size={16} />} title="Audio">
        <Slider
          label="Master"
          value={settings.masterVolume}
          formatValue={percent}
          disabled={settings.muted}
          onChange={(masterVolume) => apply({ masterVolume })}
        />
        <Slider
          label="Effects"
          value={settings.sfxVolume}
          formatValue={percent}
          disabled={settings.muted}
          onChange={(sfxVolume) => apply({ sfxVolume })}
        />
        <Slider
          label="Music"
          value={settings.musicVolume}
          formatValue={percent}
          disabled={settings.muted}
          onChange={(musicVolume) => apply({ musicVolume })}
        />
        <Toggle label="Mute all" checked={settings.muted} onChange={(muted) => apply({ muted })} />
      </SettingsSection>

      <SettingsSection icon={<Sparkles size={16} />} title="Motion">
        <SegmentedControl
          options={MOTION_OPTIONS}
          value={motionValue}
          onChange={(value) => apply({ reducedMotion: value === 'system' ? null : value === 'on' })}
          ariaLabel="Motion effects"
          size="md"
        />
        <p className="pf-settings__hint">
          Reduced tones down camera shake, flashes and particles. “System” follows your OS setting.
        </p>
      </SettingsSection>

      <SettingsSection icon={<Activity size={16} />} title="Display">
        <Toggle
          label="Show FPS counter"
          checked={settings.showFps}
          onChange={(showFps) => apply({ showFps })}
          description="Frames per second, bottom-left of the canvas."
        />
      </SettingsSection>

      <p className="pf-settings__reset-row">
        <button
          type="button"
          className="pf-settings__reset"
          onClick={() => onChange({ ...DEFAULT_UI_SETTINGS })}
        >
          Reset to defaults
        </button>
      </p>
    </div>
  );
}
