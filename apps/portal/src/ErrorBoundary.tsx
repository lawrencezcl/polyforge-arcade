/**
 * Top-level error boundary: a crash inside any page renders a readable
 * message instead of a blank document.
 */
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Link } from './Link';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  message: string | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { message: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    // eslint-disable-next-line no-console -- the only place crashes surface in production
    console.error('[portal] render error', error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.message !== null) {
      return (
        <section>
          <h1>Something went wrong</h1>
          <p>{this.state.message}</p>
          <p>
            <Link to="/">Back to the lobby</Link>
          </p>
        </section>
      );
    }
    return this.props.children;
  }
}
