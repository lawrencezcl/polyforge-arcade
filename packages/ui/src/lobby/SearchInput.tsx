import { useId } from 'react';
import { Search, X } from 'lucide-react';
import type { SearchInputProps } from './types';
import './lobby.css';

/** Text field with a search glyph and an inline clear button. */
export function SearchInput({
  value,
  onChange,
  onSubmit,
  placeholder = 'Search games',
  label = 'Search games',
  autoFocus,
}: SearchInputProps) {
  const id = useId();
  return (
    <div className="pf-search">
      <label className="pf-visually-hidden" htmlFor={id}>
        {label}
      </label>
      <Search className="pf-search__icon" aria-hidden="true" />
      <input
        id={id}
        className="pf-search__input"
        type="search"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onSubmit?.(value);
        }}
      />
      {value.length > 0 && (
        <button
          type="button"
          className="pf-search__clear"
          onClick={() => onChange('')}
          aria-label="Clear search"
        >
          <X aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
