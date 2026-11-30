import { describe, expect, it, vi } from 'vitest';
import { createStore } from './store';

describe('store', () => {
  it('merges patches and returns the new state', () => {
    const s = createStore({ a: 1, b: 'x' });
    s.setState({ a: 2 });
    expect(s.getState()).toEqual({ a: 2, b: 'x' });
  });

  it('notifies subscribers with the new state, but not on subscribe', () => {
    const s = createStore({ a: 1 });
    const fn = vi.fn();
    s.subscribe(fn);
    expect(fn).not.toHaveBeenCalled();
    s.setState({ a: 5 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith({ a: 5 });
  });

  it('does not notify when nothing changed', () => {
    const obj = { n: 1 };
    const s = createStore({ a: 1, o: obj });
    const fn = vi.fn();
    s.subscribe(fn);
    s.setState({ a: 1 });
    s.setState({ o: obj });
    s.setState({});
    expect(fn).not.toHaveBeenCalled();
    s.setState({ o: { n: 1 } }); // a new object is a change
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('stops notifying after unsubscribe, and keeps other listeners', () => {
    const s = createStore({ a: 1 });
    const f1 = vi.fn();
    const f2 = vi.fn();
    const off = s.subscribe(f1);
    s.subscribe(f2);
    off();
    s.setState({ a: 2 });
    expect(f1).not.toHaveBeenCalled();
    expect(f2).toHaveBeenCalledTimes(1);
  });

  it('lets a listener read the new state through getState', () => {
    const s = createStore({ a: 1 });
    let seen = 0;
    s.subscribe(() => {
      seen = s.getState().a;
    });
    s.setState({ a: 9 });
    expect(seen).toBe(9);
  });
});
