import type { SVGProps } from 'react';

/**
 * The Polyforge mark: a forged token — one rounded diamond pressed into
 * another. Sized by font-size so it sits inline with brand text.
 */
export function BrandMark({ className, ...rest }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className ? `pf-brand__mark ${className}` : 'pf-brand__mark'}
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <defs>
        <linearGradient id="pf-brand-amber" x1="8" y1="6" x2="24" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffd08a" />
          <stop offset="0.55" stopColor="#ffb14e" />
          <stop offset="1" stopColor="#e08f27" />
        </linearGradient>
      </defs>
      <rect
        x="7.2"
        y="7.2"
        width="17.6"
        height="17.6"
        rx="5.4"
        transform="rotate(45 16 16)"
        fill="url(#pf-brand-amber)"
      />
      <rect
        x="12.4"
        y="12.4"
        width="7.2"
        height="7.2"
        rx="2.4"
        transform="rotate(45 16 16)"
        fill="#1d1b21"
        fillOpacity="0.82"
      />
      <circle cx="16" cy="10.1" r="1.5" fill="#fff5e2" fillOpacity="0.9" />
    </svg>
  );
}
