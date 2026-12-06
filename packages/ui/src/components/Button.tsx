import { forwardRef } from 'react';
import type { ButtonProps } from './types';
import { Spinner } from './Spinner';
import './Button.css';

/**
 * The kit's workhorse button. All sizes keep a >= 44 px touch target; `sm` is
 * for dense chrome, `md` the default, `lg` for hero calls to action.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, disabled, className, children, type, ...rest },
  ref
) {
  const classes = ['pf-btn', `pf-btn--${variant}`, `pf-btn--${size}`];
  if (className) classes.push(className);
  return (
    <button
      ref={ref}
      className={classes.join(' ')}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      type={type ?? 'button'}
      {...rest}
    >
      {loading && <Spinner size="sm" label="" />}
      <span className="pf-btn__label">{children}</span>
    </button>
  );
});
