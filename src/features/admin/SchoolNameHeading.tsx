import type { DocumentReference } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { watchSchoolName } from './schoolName';

/** The school name at the top of the administrator and teacher pages. */
export function SchoolNameHeading({ school }: { school: DocumentReference }) {
  const [name, setName] = useState<string>();
  useEffect(
    () => watchSchoolName(school, setName, () => setName(undefined)),
    [school],
  );
  if (!name) return null;
  return <p className="school-name-heading">{name}</p>;
}
