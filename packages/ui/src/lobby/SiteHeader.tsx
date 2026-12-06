import { Settings } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { SearchInput } from './SearchInput';
import { IconButton } from '../components/IconButton';
import type { SiteHeaderProps } from './types';
import './lobby.css';

/**
 * Sticky site chrome: brand, search entry, settings. Compact by design — the
 * content is the star, the header is a thin quiet bar.
 */
export function SiteHeader({
  brandHref = '/',
  query,
  onQueryChange,
  onSearchSubmit,
  searchPlaceholder,
  onSettings,
}: SiteHeaderProps) {
  const hasSearch = query !== undefined && onQueryChange !== undefined;
  return (
    <header className="pf-header">
      <div className="pf-header__inner">
        <a className="pf-header__brand" href={brandHref}>
          <BrandMark />
          <span className="pf-header__wordmark">
            Polyforge <em>Arcade</em>
          </span>
        </a>
        {hasSearch && (
          <div className="pf-header__search">
            <SearchInput
              value={query ?? ''}
              onChange={onQueryChange}
              onSubmit={(value) => onSearchSubmit?.(value)}
              placeholder={searchPlaceholder ?? 'Search games'}
            />
          </div>
        )}
        <div className="pf-header__actions">
          {onSettings && (
            <IconButton label="Settings" size="sm" variant="secondary" onClick={onSettings}>
              <Settings aria-hidden="true" />
            </IconButton>
          )}
        </div>
      </div>
    </header>
  );
}
