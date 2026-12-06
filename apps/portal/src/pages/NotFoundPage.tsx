import { Link } from '../Link';

export function NotFoundPage() {
  return (
    <section>
      <h1>Page not found</h1>
      <p>The address you opened does not exist in this portal.</p>
      <p>
        <Link to="/">Back to the lobby</Link>
      </p>
    </section>
  );
}
