// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { IconButton } from './IconButton';
import { Spinner } from './Spinner';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('Button', () => {
  it('renders all four variants with distinct classes', () => {
    for (const variant of ['primary', 'secondary', 'ghost', 'danger'] as const) {
      render(<Button variant={variant}>{variant}</Button>);
      expect(screen.getByRole('button', { name: variant })).toHaveClass(`pf-btn--${variant}`);
    }
  });

  it('renders three sizes', () => {
    for (const size of ['sm', 'md', 'lg'] as const) {
      render(<Button size={size}>{size}</Button>);
      expect(screen.getByRole('button', { name: size })).toHaveClass(`pf-btn--${size}`);
    }
  });

  it('fires onClick when enabled', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Go</Button>);
    await user.click(screen.getByRole('button', { name: 'Go' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('does not fire onClick when disabled', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button onClick={onClick} disabled>
        No go
      </Button>
    );
    await user.click(screen.getByRole('button', { name: 'No go' }));
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'No go' })).toBeDisabled();
  });

  it('shows a spinner and aria-busy while loading, and disables', () => {
    render(<Button loading>Saving</Button>);
    const button = screen.getByRole('button', { name: 'Saving' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button.querySelector('.pf-spinner')).toBeInTheDocument();
  });

  it('defaults type to button', () => {
    render(<Button>Typed</Button>);
    expect(screen.getByRole('button', { name: 'Typed' })).toHaveAttribute('type', 'button');
  });
});

describe('IconButton', () => {
  it('exposes its label as the accessible name', () => {
    render(
      <IconButton label="Settings">
        <span aria-hidden="true" />
      </IconButton>
    );
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Settings' })).toHaveClass('pf-icon-btn');
  });
});

describe('Spinner', () => {
  it('renders a status indicator with a label', () => {
    render(<Spinner label="Loading levels" />);
    expect(screen.getByRole('status', { name: 'Loading levels' })).toBeInTheDocument();
  });

  it('has a default accessible label', () => {
    render(<Spinner />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});
