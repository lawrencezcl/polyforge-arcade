// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsPanel } from './SettingsPanel';
import { DEFAULT_UI_SETTINGS } from './types';
import type { UiSettings } from './types';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

function setup(overrides: Partial<UiSettings> = {}) {
  const settings: UiSettings = { ...DEFAULT_UI_SETTINGS, ...overrides };
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(<SettingsPanel settings={settings} onChange={onChange} />);
  return { onChange, user };
}

describe('SettingsPanel', () => {
  it('renders quality options with the active one selected', () => {
    setup({ quality: 'medium' });
    const group = screen.getByRole('radiogroup', { name: 'Graphics quality' });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Medium' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'High' })).toHaveAttribute('aria-checked', 'false');
  });

  it('changes quality through the segmented control', async () => {
    const { user, onChange } = setup();
    await user.click(screen.getByRole('radio', { name: 'Low' }));
    expect(onChange).toHaveBeenCalledWith({ quality: 'low' });
  });

  it('changes volumes through the sliders', () => {
    const { onChange } = setup();
    // jsdom does not step range inputs on arrow keys; fire the change directly.
    const master = screen.getByRole('slider', { name: 'Master' }) as HTMLInputElement;
    fireEvent.change(master, { target: { value: '0.85' } });
    expect(onChange).toHaveBeenCalledWith({ masterVolume: 0.85 });
  });

  it('toggles mute', async () => {
    const { user, onChange } = setup();
    await user.click(screen.getByRole('switch', { name: 'Mute all' }));
    expect(onChange).toHaveBeenCalledWith({ muted: true });
  });

  it('maps reduced motion three-state segmented control to null/true/false', async () => {
    const { user, onChange } = setup({ reducedMotion: null });
    await user.click(screen.getByRole('radio', { name: 'Reduced' }));
    expect(onChange).toHaveBeenCalledWith({ reducedMotion: true });

    onChange.mockClear();
    await user.click(screen.getByRole('radio', { name: 'Full' }));
    expect(onChange).toHaveBeenCalledWith({ reducedMotion: false });
  });

  it('toggles the FPS counter', async () => {
    const { user, onChange } = setup({ showFps: false });
    await user.click(screen.getByRole('switch', { name: /Show FPS counter/ }));
    expect(onChange).toHaveBeenCalledWith({ showFps: true });
  });

  it('resets to defaults via the reset button', async () => {
    const { user, onChange } = setup({ quality: 'low', muted: true, showFps: true });
    await user.click(screen.getByRole('button', { name: 'Reset to defaults' }));
    expect(onChange).toHaveBeenCalledWith(DEFAULT_UI_SETTINGS);
  });
});
