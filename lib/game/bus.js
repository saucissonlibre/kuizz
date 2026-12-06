const g = globalThis;

if (!g.__kuizzBus) {
  const subs = new Map();
  g.__kuizzBus = {
    subscribe(key, fn) {
      if (!subs.has(key)) subs.set(key, new Set());
      subs.get(key).add(fn);
      return () => subs.get(key)?.delete(fn);
    },
    publish(key, event) {
      for (const fn of subs.get(key) ?? []) {
        try {
          fn(event);
        } catch {
          subs.get(key)?.delete(fn);
        }
      }
    },
  };
}

export const bus = g.__kuizzBus;

export const userKey = (name) => `u:${name}`;
export const roomKey = (code) => `r:${code}`;
