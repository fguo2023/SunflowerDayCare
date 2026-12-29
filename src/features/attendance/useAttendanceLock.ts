import { useEffect, useState } from 'react';
import { doc, onSnapshot, type DocumentReference } from 'firebase/firestore';

// Families need only the lock, never the archive header or student roster.
// The server checks the private header again on every write.
export function useAttendanceLock(school: DocumentReference, day: string) {
  const [state, setState] = useState<{
    day: string;
    school: string;
    lock: 'locked' | 'error' | undefined;
  }>();
  useEffect(() => {
    const flag = doc(school, 'displayAttendanceDays', day);
    return onSnapshot(
      flag,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) return;
        setState(
          snapshot.metadata.fromCache
            ? undefined
            : {
                school: school.path,
                day,
                lock: snapshot.exists() ? 'locked' : undefined,
              },
        );
      },
      () => setState({ day, school: school.path, lock: 'error' }),
    );
  }, [school, day]);
  return state?.day === day && state.school === school.path
    ? state.lock
    : 'checking';
}
