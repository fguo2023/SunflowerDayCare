import { useCallback, useSyncExternalStore } from 'react';
import { currentDemoDayReset, demoDayResetKey } from './demoDayReset';

const serverSnapshot = () => 0;

export function useDemoDayReset(day: string, enabled: boolean) {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!enabled) return () => {};
      function onStorage(event: StorageEvent) {
        if (event.key === demoDayResetKey(day) || event.key === null) notify();
      }
      window.addEventListener('storage', onStorage);
      window.addEventListener('pageshow', notify);
      return () => {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener('pageshow', notify);
      };
    },
    [day, enabled],
  );
  const getSnapshot = useCallback(
    () => (enabled ? currentDemoDayReset(day) : 0),
    [day, enabled],
  );
  return useSyncExternalStore(subscribe, getSnapshot, serverSnapshot);
}
