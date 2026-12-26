import {
  collection,
  doc,
  serverTimestamp,
  type DocumentReference,
  type Transaction,
} from 'firebase/firestore';
import { schoolDayAt } from '../pickup/schoolPickupTime';

export const managementActivityKinds = [
  'student-enrolled',
  'student-graduated',
  'student-deactivated',
  'student-restored',
  'student-renamed',
  'student-deleted',
  'student-program-changed',
  'student-leave-deleted',
  'student-leave-dates-changed',
  'leave-request-deleted',
  'student-attendance-made-up',
  'teacher-added',
  'teacher-deleted',
  'teacher-deactivated',
  'teacher-restored',
  'teacher-renamed',
  'parent-linked',
  'parent-unlinked',
  'parent-link-replaced',
  'pickup-address-saved',
  'pickup-address-deleted',
  'school-hours-saved',
  'school-calendar-saved',
  'school-renamed',
  'term-start-saved',
  'term-data-cleared',
  'term-data-restored',
] as const;

export type ManagementActivityKind = (typeof managementActivityKinds)[number];

export type ManagementActivityDetails = {
  kind: ManagementActivityKind;
  subjectId: string;
  name?: string;
  preferredName?: string;
  previousName?: string;
  previousPreferredName?: string;
  relatedId?: string;
  relatedName?: string;
  replacementId?: string;
  replacementName?: string;
  /** For student-program-changed: the programs the student is now in. */
  regular?: boolean;
  weekend?: boolean;
};

// The rules require the actor's head and the matching immutable event to be
// written atomically with the actual management change.
export function writeManagementActivity(
  transaction: Transaction,
  school: DocumentReference,
  actorUid: string,
  details: ManagementActivityDetails,
) {
  const day = schoolDayAt(Date.now());
  const event = doc(
    collection(school, 'managementActivityDays', day, 'events'),
  );
  transaction.set(event, {
    ...details,
    actorUid,
    at: serverTimestamp(),
  });
  transaction.set(doc(school, 'managementActivityHeads', actorUid), {
    day,
    eventId: event.id,
    at: serverTimestamp(),
  });
}
