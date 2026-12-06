import { TriangleAlert, ArrowLeft } from 'lucide-react';
import type { ErrorScreenProps } from './types';
import { Button } from '../components/Button';
import './game.css';

/**
 * Friendly mount/runtime failure screen. The raw message is summarised in a
 * monospace box so the page never reads like a raw stack trace.
 */
export function ErrorScreen({
  message,
  title = 'Something went wrong',
  detail,
  onRetry,
  onExit,
}: ErrorScreenProps) {
  return (
    <div className="pf-overlay pf-overlay--error">
      <div className="pf-error" role="alert">
        <div className="pf-error__badge" aria-hidden="true">
          <TriangleAlert />
        </div>
        <h2 className="pf-error__title">{title}</h2>
        <p className="pf-error__copy">The run could not start. Your saves are safe — give it another go.</p>
        <pre className="pf-error__detail">{detail ? `${detail}\n\n${message}` : message}</pre>
        <div className="pf-error__actions">
          {onRetry && (
            <Button variant="primary" size="md" onClick={onRetry}>
              Try again
            </Button>
          )}
          {onExit && (
            <Button variant="secondary" size="md" onClick={onExit}>
              <ArrowLeft aria-hidden="true" /> Back to lobby
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
