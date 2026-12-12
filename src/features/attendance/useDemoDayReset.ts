import { useCallback, useSyncExternalStore } from 'react';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import {
  currentDemoDayReset,
  demoDayResetKey,
  readDemoDayReset,
} from './demoDayReset';

const resetEvent = 'sunflower-connect-demo-day-reset';
const serverSnapshot = () => 0;

export function useDemoDayReset(day: string, enabled: boolean) {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!enabled) return () => {};
      function onStorage(event: StorageEvent) {
        if (event.key === demoDayResetKey(day) || event.key === null) notify();
      }
      window.addEventListener('storage', onStorage);
      window.addEventListener(resetEvent, notify);
      window.addEventListener('pageshow', notify);
      return () => {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener(resetEvent, notify);
        window.removeEventListener('pageshow', notify);
      };
    },
    [day, enabled],
  );
  const getSnapshot = useCallback(
    () => (enabled ? currentDemoDayReset(day) : 0),
    [day, enabled],
  );
  const version = useSyncExternalStore(subscribe, getSnapshot, serverSnapshot);

  function resetToday() {
    const now = Date.now();
    if (!enabled || day !== schoolDayAt(now)) return false;
    try {
      const storage = window.localStorage;
      const next = Math.max(now, readDemoDayReset(storage, day) + 1);
      storage.setItem(demoDayResetKey(day), String(next));
      window.dispatchEvent(new Event(resetEvent));
      return true;
    } catch {
      return false;
    }
  }

  return { version, resetToday };
}
