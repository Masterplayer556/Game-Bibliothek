// Pages get the library through a render function (LibraryGate), where hooks cannot run.
// These helpers remember a result instead: computed again only for a new library (a reload)
// or other arguments, not on every render (a sync run polling, a filter tapped, a tab switched).

/**
 * Wraps `fn` so that it keeps its last result per first argument (an object such as the
 * library) and returns it while the other arguments are the same (compared with Object.is).
 */
export function memoPerObject<A extends object, Rest extends unknown[], R>(fn: (first: A, ...rest: Rest) => R): (first: A, ...rest: Rest) => R {
  const cache = new WeakMap<A, { rest: Rest; value: R }>();
  return (first, ...rest) => {
    const hit = cache.get(first);
    if (hit && hit.rest.length === rest.length && hit.rest.every((v, i) => Object.is(v, rest[i]))) return hit.value;
    const value = fn(first, ...rest);
    cache.set(first, { rest, value });
    return value;
  };
}
