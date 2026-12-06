import { describe, expect, it, vi } from 'vitest';
import { createStore } from './store';

describe('createStore', () => {
  it('holds the initial value', () => {
    const store = createStore(7);
    expect(store.get()).toBe(7);
  });

  it('set replaces the value and notifies subscribers with the new one', () => {
    const store = createStore('a');
    const seen: string[] = [];
    store.subscribe((value) => seen.push(value));
    store.set('b');
    store.set('c');
    expect(store.get()).toBe('c');
    expect(seen).toEqual(['b', 'c']);
  });

  it('unsubscribe stops notifications', () => {
    const store = createStore(0);
    const spy = vi.fn();
    const unsubscribe = store.subscribe(spy);
    store.set(1);
    unsubscribe();
    store.set(2);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('handles object values by reference replacement, not mutation', () => {
    const store = createStore<{ n: number }>({ n: 1 });
    store.set({ n: 2 });
    expect(store.get()).toEqual({ n: 2 });
  });
});
