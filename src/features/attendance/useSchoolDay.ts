import { useEffect, useState } from 'react';
import { schoolTime } from '../admin/openingTime';
import { nextSchoolMidnight, schoolDayAt } from '../pickup/schoolPickupTime';

function useSchoolClock(
  read: (now: number) => string,
  nextTick: (now: number) => number,
) {
  const [value, setValue] = useState(() => read(Date.now()));

  useEffect(() => {
    let timer: number;
    function reconcile() {
      window.clearTimeout(timer);
      const now = Date.now();
      setValue(read(now));
      timer = window.setTimeout(reconcile, nextTick(now) - now);
    }

    reconcile();
    window.addEventListener('focus', reconcile);
    window.addEventListener('pageshow', reconcile);
    document.addEventListener('visibilitychange', reconcile);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', reconcile);
      window.removeEventListener('pageshow', reconcile);
      document.removeEventListener('visibilitychange', reconcile);
    };
  }, [read, nextTick]);

  return value;
}

export function useSchoolDay() {
  return useSchoolClock(schoolDayAt, nextSchoolMidnight);
}

function nextMinute(now: number) {
  return now - (now % 60_000) + 60_000;
}

export function useSchoolMinute() {
  return useSchoolClock(schoolTime.format, nextMinute);
}
