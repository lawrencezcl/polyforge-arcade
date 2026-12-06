/** Full catalog listing. */
import { Link } from '../Link';
import { catalog } from '../catalog';

export function GamesPage() {
  return (
    <>
      <h1>All games</h1>
      {catalog.length === 0 ? (
        <p>No games have been added yet.</p>
      ) : (
        <ul>
          {catalog.map((game) => (
            <li key={game.id}>
              <Link to={`/game/${game.id}`}>{game.title}</Link> — {game.tagline}{' '}
              <span>
                ({game.category}, {game.difficulty})
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
