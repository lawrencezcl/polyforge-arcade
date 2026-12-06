import { forwardRef } from 'react';
import type { IconButtonProps } from './types';
import './Button.css';

/**
 * A square icon-only button. `label` is the accessible name — there is no
 * visible text. Shares the Button visual system.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, variant = 'ghost', size = 'md', className, children, type, ...rest },
  ref
) {
  const classes = ['pf-btn', `pf-btn--${variant}`, 'pf-icon-btn', `pf-icon-btn--${size}`];
  if (className) classes.push(className);
  return (
    <button
      ref={ref}
      className={classes.join(' ')}
      aria-label={label}
      title={label}
      type={type ?? 'button'}
      {...rest}
    >
      {children}
    </button>
  );
});
