/**
 * Portal shell. Rendering is client-only: the prerender step injects static
 * HTML into #root for crawlers and first paint, and `main.tsx` replaces it
 * wholesale with `createRoot` (see the note there).
 */
import { ErrorBoundary } from './ErrorBoundary';
import { Link } from './Link';
import { useRoute } from './router';
import { CategoryPage } from './pages/CategoryPage';
import { GamePage } from './pages/GamePage';
import { GamesPage } from './pages/GamesPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';

function RouteView() {
  const route = useRoute();
  switch (route.name) {
    case 'home':
      return <HomePage />;
    case 'games':
      return <GamesPage />;
    case 'game':
      return <GamePage slug={route.slug} />;
    case 'category':
      return <CategoryPage slug={route.slug} />;
    case 'notFound':
      return <NotFoundPage />;
  }
}

export default function App() {
  return (
    <>
      <header>
        <nav aria-label="Main">
          <Link to="/">Polyforge Arcade</Link> · <Link to="/games">Games</Link>
        </nav>
      </header>
      <main>
        <ErrorBoundary>
          <RouteView />
        </ErrorBoundary>
      </main>
      <footer>
        <small>madeplay.fun — rebuild preview</small>
      </footer>
    </>
  );
}
