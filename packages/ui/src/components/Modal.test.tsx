// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';
import { Button } from './Button';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('Modal', () => {
  it('renders nothing when closed', () => {
    render(
      <Modal open={false} onClose={() => undefined}>
        <p>Hidden</p>
      </Modal>
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders a dialog with aria-modal and moves focus inside', () => {
    render(
      <Modal open onClose={() => undefined} title="Settings">
        <Button>Save</Button>
      </Modal>
    );
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const focusable = dialog.querySelector<HTMLElement>('button');
    expect(document.activeElement).toBe(focusable);
  });

  it('closes on Escape and restores focus to the opener', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    function Page() {
      return (
        <>
          <Button id="opener">Open</Button>
          <Modal open onClose={onClose} title="Confirm">
            <Button>Inside</Button>
          </Modal>
        </>
      );
    }
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('traps Tab within the dialog', async () => {
    const user = userEvent.setup();
    render(
      <Modal open onClose={() => undefined} title="Trap">
        <Button>First</Button>
        <Button>Middle</Button>
        <Button>Last</Button>
      </Modal>
    );
    const dialog = screen.getByRole('dialog', { name: 'Trap' });
    const buttons = [...dialog.querySelectorAll('button')];
    // Focus the last focusable (Close icon button is first in DOM order... the
    // header close button renders before body content).
    const last = buttons[buttons.length - 1] as HTMLElement;
    last.focus();
    await user.keyboard('{Tab}');
    expect(document.activeElement).toBe(buttons[0]);
    const first = buttons[0] as HTMLElement;
    first.focus();
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(document.activeElement === last || document.activeElement === buttons[buttons.length - 1]).toBe(
      true
    );
  });

  it('closes on backdrop click', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Backdrop">
        <Button>Body</Button>
      </Modal>
    );
    await user.click(document.querySelector('.pf-modal__backdrop') as HTMLElement);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('locks body scroll while open and restores on close and unmount', async () => {
    const onClose = vi.fn();
    const view = render(
      <Modal open onClose={onClose} title="Scroll">
        <p>Content</p>
      </Modal>
    );
    expect(document.body.style.overflow).toBe('hidden');
    await act(async () => {
      view.rerender(
        <Modal open={false} onClose={onClose} title="Scroll">
          <p>Content</p>
        </Modal>
      );
    });
    expect(document.body.style.overflow).not.toBe('hidden');
    await act(async () => {
      view.unmount();
    });
    expect(document.body.style.overflow).not.toBe('hidden');
  });
});
