import { BrandMark } from './BrandMark';
import type { SiteFooterColumn } from './types';
import './lobby.css';

const DEFAULT_COLUMNS: SiteFooterColumn[] = [
  {
    title: 'Arcade',
    links: [
      { label: 'All games', href: '/games' },
      { label: 'New', href: '/games?sort=new' },
      { label: 'Daily challenges', href: '/games?sort=daily' },
    ],
  },
  {
    title: 'About',
    links: [
      { label: 'The workshop', href: '/about' },
      { label: 'For developers', href: '/developers' },
    ],
  },
  {
    title: 'Support',
    links: [
      { label: 'Help', href: '/help' },
      { label: 'Privacy', href: '/privacy' },
      { label: 'Terms', href: '/terms' },
    ],
  },
];

export interface SiteFooterProps {
  columns?: SiteFooterColumn[];
  note?: string;
}

/** Quiet site footer: brand line, link columns, copyright. */
export function SiteFooter({ columns = DEFAULT_COLUMNS, note = 'Handmade miniature games. Play nicely.' }: SiteFooterProps) {
  return (
    <footer className="pf-footer">
      <div className="pf-footer__inner">
        <div className="pf-footer__brand">
          <BrandMark />
          <span className="pf-footer__wordmark">
            Polyforge <em>Arcade</em>
          </span>
          <p className="pf-footer__note">{note}</p>
        </div>
        <nav className="pf-footer__columns" aria-label="Footer">
          {columns.map((column) => (
            <div key={column.title} className="pf-footer__column">
              <h2 className="pf-eyebrow">{column.title}</h2>
              <ul>
                {column.links.map((link) => (
                  <li key={link.href}>
                    <a href={link.href}>{link.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <p className="pf-footer__legal">© 2026 Polyforge Arcade · madeplay.fun</p>
    </footer>
  );
}
