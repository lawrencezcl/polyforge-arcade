// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, renderHook, act } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useStore } from './useStore';
import { createManualStore } from '../testing';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('useStore', () => {
  it('returns the current value and follows updates', () => {
    const store = createManualStore({ score: 10 });
    const { result } = renderHook(() => useStore(store));
    expect(result.current.score).toBe(10);
    act(() => {
      store.set({ score: 42 });
    });
    expect(result.current.score).toBe(42);
  });

  it('re-renders the consumer on store changes', () => {
    const store = createManualStore(0);
    let renders = 0;
    function Consumer() {
      const value = useStore(store);
      renders += 1;
      return <span>{value}</span>;
    }
    const { getByText } = render(<Consumer />);
    expect(getByText('0')).toBeInTheDocument();
    act(() => {
      store.set(1);
    });
    expect(getByText('1')).toBeInTheDocument();
    expect(renders).toBeGreaterThanOrEqual(2);
  });

  it('unsubscribes on unmount', () => {
    const store = createManualStore(0);
    const probe = renderHook(() => useStore(store));
    const { result } = probe;
    void result;
    probe.unmount();
    // A store update after unmount must not throw even though nobody listens.
    expect(() => store.set(2)).not.toThrow();
  });

  it('supports a component reading two stores', () => {
    const a = createManualStore('a');
    const b = createManualStore('b');
    function Consumer() {
      const first = useStore(a);
      const second = useStore(b);
      return (
        <span>
          {first}-{second}
        </span>
      );
    }
    const { getByText } = render(<Consumer />);
    expect(getByText('a-b')).toBeInTheDocument();
  });
});
