/**
 * Entry point. Takeover strategy for prerendered pages: `createRoot` replaces
 * the static subtree injected by tools/prerender.mjs in one commit — no
 * hydration diff, no mismatch warnings, deterministic even if the static
 * markup and the app ever drift. The static HTML exists for crawlers and for
 * painting before the bundle executes.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

const container = document.querySelector<HTMLElement>('#root');
if (!container) throw new Error('#root element is missing from index.html');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
