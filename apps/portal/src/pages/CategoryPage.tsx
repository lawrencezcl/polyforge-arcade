import { Link } from '../Link';
import { gamesByCategory } from '../catalog';
import { NotFoundPage } from './NotFoundPage';

export function CategoryPage({ slug }: { slug: string }) {
  const games = gamesByCategory(slug);
  if (games.length === 0) return <NotFoundPage />;
  return (
    <>
      <h1>{slug} games</h1>
      <ul>
        {games.map((game) => (
          <li key={game.id}>
            <Link to={`/game/${game.id}`}>{game.title}</Link> — {game.tagline}
          </li>
        ))}
      </ul>
    </>
  );
}
