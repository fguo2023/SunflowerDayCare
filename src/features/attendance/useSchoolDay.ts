import { useEffect, useState } from 'react';
import { nextSchoolMidnight, schoolDayAt } from '../pickup/schoolPickupTime';

export function useSchoolDay() {
  const [day, setDay] = useState(() => schoolDayAt(Date.now()));

  useEffect(() => {
    let timer: number;
    function reconcile() {
      window.clearTimeout(timer);
      const now = Date.now();
      setDay(schoolDayAt(now));
      timer = window.setTimeout(reconcile, nextSchoolMidnight(now) - now);
    }

    reconcile();
    window.addEventListener('focus', reconcile);
    document.addEventListener('visibilitychange', reconcile);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', reconcile);
      document.removeEventListener('visibilitychange', reconcile);
    };
  }, []);

  return day;
}
