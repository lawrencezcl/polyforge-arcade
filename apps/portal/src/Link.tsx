/**
 * Internal link that uses History navigation for plain left-clicks and falls
 * back to normal anchor behavior for modified clicks / external URLs.
 */
import type { ComponentProps } from 'react';
import { href, navigate } from './router';

export interface LinkProps extends ComponentProps<'a'> {
  to: string;
}

export function Link({ to, children, onClick, ...rest }: LinkProps) {
  return (
    <a
      href={href(to)}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
