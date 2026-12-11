import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {canonicalDeepLink, parseLegacyRoute} from './routing';

const route = parseLegacyRoute(window.location.href);

if (route.kind === 'landing') {
  // /games/<slug> is a prerendered content page: the HTML *is* the page. Mounting
  // the app here would swap 400 words of crawlable copy for a 300 KB WebGL
  // bundle, so the landing route deliberately boots no JavaScript at all.
} else {
  // Legacy ?game=<slug> links are 301'd at the edge in production; inside the app
  // we rewrite the address bar so the URL a user copies is the canonical one.
  const canonical = canonicalDeepLink(window.location.href);
  if (canonical) window.history.replaceState({}, '', canonical);

  const container = document.getElementById('root');
  if (container) {
    createRoot(container).render(
      <App
        mode={route.kind}
        gameId={route.kind === 'play' ? route.gameId : undefined}
      />,
    );
  }
}
