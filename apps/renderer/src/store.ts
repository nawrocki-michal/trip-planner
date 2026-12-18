/** Per-device state (selected day, variants, checklist). Keys are prefixed with the trip slug. */
export interface Store {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): void;
}

export function createStore(slug: string): Store {
  const k = (key: string) => `${slug}:${key}`;
  return {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(k(key));
        return v === null ? fallback : JSON.parse(v);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(k(key), JSON.stringify(value));
      } catch {
        /* private mode or quota: state just doesn't persist */
      }
    },
  };
}
