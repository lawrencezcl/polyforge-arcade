/**
 * Lobby page. Content mirrors what the prerender step emits for '/' so the
 * static HTML and the hydrated app tell the same story.
 */
import { Link } from '../Link';
import { catalog, categories } from '../catalog';

export function HomePage() {
  const flagship = catalog.filter((game) => game.status === 'flagship');
  return (
    <>
      <h1>Polyforge Arcade</h1>
      <p>
        A collection of real-time 3D browser games: physics toys, racers, puzzles and daily-seed challenges.
        Nothing to install, everything runs in the page.
      </p>
      {catalog.length === 0 ? (
        <p>The catalog is being rebuilt. Games appear here as they are added.</p>
      ) : (
        <>
          <section aria-labelledby="featured-heading">
            <h2 id="featured-heading">Featured</h2>
            <ul>
              {flagship.map((game) => (
                <li key={game.id}>
                  <Link to={`/game/${game.id}`}>{game.title}</Link> — {game.tagline}
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="browse-heading">
            <h2 id="browse-heading">Browse by category</h2>
            <ul>
              {categories().map((category) => (
                <li key={category}>
                  <Link to={`/category/${category}`}>{category}</Link>{' '}
                  <span>({catalog.filter((game) => game.category === category).length})</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}
