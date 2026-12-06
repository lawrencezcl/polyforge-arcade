/**
 * One game's page. The prerender step emits the same sections as static HTML;
 * this component re-renders them from the eager catalog once the app mounts.
 * The "load module" button exercises the lazy `game.ts` import path.
 */
import { useState } from 'react';
import { Link } from '../Link';
import { getGame, loadGame } from '../catalog';
import { NotFoundPage } from './NotFoundPage';

type LoadState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'error'; message: string };

export function GamePage({ slug }: { slug: string }) {
  const game = getGame(slug);
  const [load, setLoad] = useState<LoadState>({ kind: 'idle' });

  if (!game) return <NotFoundPage />;

  async function onLoadModule(): Promise<void> {
    setLoad({ kind: 'loading' });
    const def = await loadGame(slug);
    if (!def) {
      setLoad({ kind: 'error', message: 'This game module has not shipped yet.' });
      return;
    }
    setLoad({ kind: 'idle' });
    window.alert(`Loaded "${def.meta.title}" — the game host arrives with the UI kit.`);
  }

  return (
    <article>
      <h1>{game.title}</h1>
      <p>{game.tagline}</p>
      <p>
        <Link to="/games">← All games</Link>{' '}
        <Link to={`/category/${game.category}`}>More {game.category}</Link>
      </p>
      <section aria-labelledby="about-heading">
        <h2 id="about-heading">About</h2>
        <p>{game.description}</p>
      </section>
      <section aria-labelledby="how-heading">
        <h2 id="how-heading">How to play</h2>
        <ol>
          {game.howToPlay.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="controls-heading">
        <h2 id="controls-heading">Controls</h2>
        <ul>
          {game.controls.map((control) => (
            <li key={`${control.device}-${control.label}`}>
              <strong>{control.device}</strong>: {control.label}
            </li>
          ))}
        </ul>
      </section>
      {game.tips && game.tips.length > 0 && (
        <section aria-labelledby="tips-heading">
          <h2 id="tips-heading">Tips</h2>
          <ul>
            {game.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="modes-heading">
        <h2 id="modes-heading">Modes</h2>
        <ul>
          {game.modes.map((mode) => (
            <li key={mode.id}>
              <strong>{mode.name}</strong>
              {mode.description ? ` — ${mode.description}` : ''}
              {mode.seeded ? ' · daily seed' : ''}
              {mode.leaderboard ? ' · leaderboard' : ''}
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="media-heading">
        <h2 id="media-heading">Screenshots</h2>
        <img src={game.posterUrl} alt={`${game.title} poster`} />
        {game.screenshotUrls.map((url) => (
          <img key={url} src={url} alt={`${game.title} screenshot`} />
        ))}
      </section>
      <p>
        <button type="button" onClick={() => void onLoadModule()}>
          {load.kind === 'loading' ? 'Loading…' : 'Load game module'}
        </button>
        {load.kind === 'error' && <span> {load.message}</span>}
      </p>
    </article>
  );
}
