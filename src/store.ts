/**
 * Where cached schedules live. Two async callbacks; the library never knows what's behind them
 * (memory, Redis, SQL, ...). Values are JSON strings. `set(key, null)` deletes.
 */
export interface Store {
  get(key: string): Promise<string | null>;
  set(key: string, value: string | null): Promise<void>;
}

/** The default store: a map in this process's memory. */
export function memoryStore(): Store {
  const entries = new Map<string, string>();
  return {
    get: (key) => Promise.resolve(entries.get(key) ?? null),
    set: (key, value) => {
      if (value === null) entries.delete(key);
      else entries.set(key, value);
      return Promise.resolve();
    },
  };
}
