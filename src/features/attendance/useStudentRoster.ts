import {
  collection,
  onSnapshot,
  type DocumentReference,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { studentName } from './studentName';

export type SchoolStudent = {
  id: string;
  name: string;
  active: boolean;
  englishName?: string;
  preferredName?: string;
};

export function useStudentRoster(school: DocumentReference) {
  const [students, setStudents] = useState<SchoolStudent[] | 'denied'>();

  useEffect(
    () =>
      onSnapshot(
        collection(school, 'students'),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites) return;
          setStudents(
            snapshot.metadata.fromCache
              ? undefined
              : snapshot.docs
                  .flatMap((record) => {
                    const { active, displayName, preferredName } =
                      record.data();
                    return typeof displayName === 'string'
                      ? [
                          {
                            id: record.id,
                            name: studentName(displayName, preferredName),
                            englishName: displayName,
                            preferredName:
                              typeof preferredName === 'string'
                                ? preferredName
                                : '',
                            active: active === true,
                          },
                        ]
                      : [];
                  })
                  .sort((a, b) => a.name.localeCompare(b.name)),
          );
        },
        () => setStudents('denied'),
      ),
    [school],
  );
  return students;
}
