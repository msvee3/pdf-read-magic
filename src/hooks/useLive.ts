import { liveQuery } from 'dexie';
import { useEffect, useState, type DependencyList } from 'react';

/** Subscribe to a Dexie live query. Returns `initial` until the first result arrives. */
export function useLive<T>(querier: () => Promise<T> | T, deps: DependencyList, initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const sub = liveQuery(querier).subscribe({
      next: setValue,
      error: (e) => console.error('[liveQuery]', e),
    });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}
