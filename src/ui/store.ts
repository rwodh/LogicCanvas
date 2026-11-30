/** Tiny observable store (DESIGN §3): shallow-merge updates, notify only when a field changed. */
export type Listener<T> = (state: Readonly<T>) => void;

export interface Store<T extends object> {
  getState(): Readonly<T>;
  /** Merges `patch` into the state. Listeners run only if some field changed (Object.is). */
  setState(patch: Partial<T>): void;
  /** Returns an unsubscribe function. Listeners are not called on subscribe. */
  subscribe(listener: Listener<T>): () => void;
}

export function createStore<T extends object>(initial: T): Store<T> {
  let state: T = initial;
  const listeners = new Set<Listener<T>>();
  return {
    getState: () => state,
    setState(patch) {
      let changed = false;
      for (const key of Object.keys(patch) as (keyof T)[]) {
        if (!Object.is(state[key], patch[key])) {
          changed = true;
          break;
        }
      }
      if (!changed) return;
      state = { ...state, ...patch };
      for (const l of [...listeners]) l(state);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
