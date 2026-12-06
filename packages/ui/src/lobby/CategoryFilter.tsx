import type { CategoryId } from '@polyforge/game-sdk';
import type { CategoryOption } from './types';
import './lobby.css';

export interface CategoryFilterProps {
  categories: CategoryOption[];
  value: CategoryId | 'all';
  onChange: (value: CategoryId | 'all') => void;
  ariaLabel?: string;
}

/** Row of selection chips. Scrolls horizontally on narrow screens. */
export function CategoryFilter({ categories, value, onChange, ariaLabel = 'Filter by category' }: CategoryFilterProps) {
  return (
    <div className="pf-filter" role="group" aria-label={ariaLabel}>
      {categories.map((category) => {
        const active = category.id === value;
        return (
          <button
            key={category.id}
            type="button"
            className={`pf-filter__chip${active ? ' pf-filter__chip--active' : ''}`}
            aria-pressed={active}
            onClick={() => onChange(category.id)}
          >
            {category.label}
            {category.count !== undefined && <span className="pf-filter__count">{category.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
