/**
 * Turns `KeyboardEvent.code` values into short, human key hints for HUD
 * action buttons. Unknown codes fall back to the code with prefixes stripped.
 */
import type { InputBindings } from '@polyforge/game-sdk';

const KEY_LABELS: Record<string, string> = {
  Space: 'Space',
  Enter: 'Enter',
  Escape: 'Esc',
  Tab: 'Tab',
  Backspace: 'Backspace',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'Ctrl',
  AltLeft: 'Alt',
  AltRight: 'Alt',
  MetaLeft: 'Cmd',
  MetaRight: 'Cmd',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  CapsLock: 'Caps',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
};

export function formatKey(code: string): string {
  if (KEY_LABELS[code]) return KEY_LABELS[code] as string;
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

/** First bound key of an action, formatted for display. */
export function keyHintForAction(bindings: InputBindings | undefined, action: string): string | undefined {
  const keys = bindings?.[action]?.keys;
  if (!keys || keys.length === 0) return undefined;
  return formatKey(keys[0] as string);
}
