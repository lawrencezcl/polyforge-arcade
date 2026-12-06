/**
 * Applies the in-app "reduce motion" setting to the document root.
 * `null` follows the OS `prefers-reduced-motion`; `true`/`false` override it.
 * The base.css motion-kill rules key off `data-motion`.
 */
export function applyMotionPreference(reduced: boolean | null): void {
  const root = document.documentElement;
  if (reduced === null) delete root.dataset.motion;
  else root.dataset.motion = reduced ? 'reduced' : 'full';
}
