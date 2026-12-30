import { FirebaseError } from 'firebase/app';
import {
  collection,
  doc,
  getDocFromServer,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  type DocumentReference,
} from 'firebase/firestore';
import type { ParentProfileDetails } from './ParentProfile';
import { studentName } from '../attendance/studentName';
import { writeManagementActivity } from '../admin/managementActivity';
import { parentContactDocument, type ParentContact } from './parentContact';
import {
  legacyRelationship,
  parseRelationship,
  relationshipFields,
  type RelationshipChoice,
} from './guardianRelationship';

export type FamilyChild = { id: string; name: string };

export function watchParentChildren(
  school: DocumentReference,
  uid: string,
  onChildren: (children: FamilyChild[] | undefined) => void,
  onError: () => void,
) {
  const subscriptions = new Map<
    string,
    { name?: string; ready: boolean; stop: () => void }
  >();

  function stopChildren() {
    for (const subscription of subscriptions.values()) subscription.stop();
    subscriptions.clear();
  }

  function publish() {
    const children: FamilyChild[] = [];
    let loading = false;
    for (const [id, child] of subscriptions) {
      if (!child.ready) loading = true;
      if (child.name !== undefined) children.push({ id, name: child.name });
    }
    onChildren(
      loading && children.length === 0
        ? undefined
        : children.sort((a, b) => a.name.localeCompare(b.name)),
    );
  }

  const stopRefs = onSnapshot(
    collection(school, 'members', uid, 'studentRefs'),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache) {
        stopChildren();
        onChildren(undefined);
        return;
      }

      const ids = new Set(snapshot.docs.map(({ id }) => id));
      for (const [id, child] of subscriptions) {
        if (!ids.has(id)) {
          child.stop();
          subscriptions.delete(id);
        }
      }
      for (const id of ids) {
        if (subscriptions.has(id)) continue;
        const child: { name?: string; ready: boolean; stop: () => void } = {
          ready: false,
          stop: onSnapshot(
            doc(school, 'students', id),
            { includeMetadataChanges: true },
            (student) => {
              if (student.metadata.fromCache || subscriptions.get(id) !== child)
                return;
              const data = student.data();
              child.name =
                typeof data?.displayName === 'string'
                  ? studentName(data.displayName, data.preferredName)
                  : undefined;
              child.ready = true;
              publish();
            },
            (error) => {
              if (subscriptions.get(id) !== child) return;
              child.name = undefined;
              child.ready = true;
              publish();
              if (error.code !== 'permission-denied') onError();
            },
          ),
        };
        subscriptions.set(id, child);
      }
      publish();
    },
    () => {
      stopChildren();
      onError();
    },
  );
  return () => {
    stopRefs();
    stopChildren();
  };
}

export async function readParentChildren(
  school: DocumentReference,
  studentIds: string[],
) {
  const children = await Promise.all(
    studentIds.map(async (id): Promise<FamilyChild | undefined> => {
      try {
        const snapshot = await getDocFromServer(doc(school, 'students', id));
        const data = snapshot.data();
        if (typeof data?.displayName === 'string')
          return {
            id,
            name: studentName(data.displayName, data.preferredName),
          };
      } catch (error) {
        if (!(
          error instanceof FirebaseError && error.code === 'permission-denied'
        )) {
          throw error;
        }
      }
    }),
  );
  return children
    .filter((child) => child !== undefined)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveParentAccount(
  school: DocumentReference,
  uid: string,
  profile: ParentProfileDetails,
) {
  const db = school.firestore;
  const reference = doc(db, 'users', uid);
  await runTransaction(db, async (transaction) => {
    await transaction.get(reference);
    transaction.update(reference, {
      displayName: profile.name,
      contactEmail: profile.email,
    });
    transaction.set(parentContactDocument(school, uid), {
      email: profile.email.trim(),
      phone: profile.phone?.trim() ?? '',
    });
  });
}

export async function submitParentApplication(
  school: DocumentReference,
  uid: string,
  name: string,
  email: string,
  contact: ParentContact,
  relationship: RelationshipChoice | undefined,
  /** The children the parent names (required); the school confirms each link. */
  details: { childNames: string },
) {
  const db = school.firestore;
  const application = doc(school, 'parentApplications', uid);
  const childNames = details.childNames.trim();
  if (!childNames) throw new Error('Children’s names are required.');
  const profile = doc(db, 'users', uid);
  const contactRef = parentContactDocument(school, uid);
  await runTransaction(db, async (transaction) => {
    const [existingApplication, existingProfile] = await Promise.all([
      transaction.get(application),
      transaction.get(profile),
    ]);
    if (existingApplication.exists()) return;
    transaction.set(contactRef, contact);
    transaction.set(application, {
      displayName: name,
      email,
      ...(relationship && relationshipFields(relationship)),
      childNames,
      status: 'pending',
      submittedAt: serverTimestamp(),
    });
    if (!existingProfile.exists()) {
      transaction.set(profile, { displayName: name, contactEmail: '' });
    }
  });
}

const guardianGrant = (relationship: RelationshipChoice) => ({
  authorized: true,
  ...relationshipFields(relationship),
});

/**
 * The parent's own relationship to each linked child, as the school
 * recorded it on the link (owner, 2026-12-29: shown beside the login).
 * A child whose link cannot be read is left out.
 */
export function watchOwnRelationships(
  school: DocumentReference,
  uid: string,
  studentIds: readonly string[],
  onRelationships: (
    relationships: ReadonlyMap<string, RelationshipChoice>,
  ) => void,
) {
  const values = new Map<string, RelationshipChoice>();
  const stops = studentIds.map((studentId) =>
    onSnapshot(
      doc(school, 'guardians', studentId, 'grants', uid),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.fromCache) return;
        const data = snapshot.data();
        if (data) values.set(studentId, parseRelationship(data));
        else values.delete(studentId);
        onRelationships(new Map(values));
      },
      () => {
        values.delete(studentId);
        onRelationships(new Map(values));
      },
    ),
  );
  return () => {
    for (const stop of stops) stop();
  };
}

/** The relationship each linked child's grant records, for the administrator. */
export async function loadGuardianRelationships(
  school: DocumentReference,
  uid: string,
  studentIds: readonly string[],
) {
  const entries = await Promise.all(
    studentIds.map(
      async (studentId) =>
        [
          studentId,
          parseRelationship(
            (
              await getDocFromServer(
                doc(school, 'guardians', studentId, 'grants', uid),
              )
            ).data() ?? {},
          ),
        ] as const,
    ),
  );
  return new Map(entries);
}

/** Administrator: corrects how a linked parent is related to the child. */
/** Corrects the relationship a waiting parent stated when applying. */
export async function updateApplicationRelationship(
  school: DocumentReference,
  uid: string,
  relationship: RelationshipChoice,
) {
  const application = doc(school, 'parentApplications', uid);
  await runTransaction(school.firestore, async (transaction) => {
    const snapshot = await transaction.get(application);
    if (snapshot.data()?.status !== 'pending')
      throw new Error('The application is no longer waiting.');
    transaction.update(application, relationshipFields(relationship));
  });
}

export async function updateGuardianRelationship(
  school: DocumentReference,
  uid: string,
  studentId: string,
  relationship: RelationshipChoice,
) {
  const grant = doc(school, 'guardians', studentId, 'grants', uid);
  await runTransaction(school.firestore, async (transaction) => {
    if (!(await transaction.get(grant)).exists())
      throw new Error('The parent is no longer linked to this student.');
    transaction.update(grant, relationshipFields(relationship));
  });
}

function studentLink(
  school: DocumentReference,
  uid: string,
  studentId: string,
) {
  return {
    grant: doc(school, 'guardians', studentId, 'grants', uid),
    reference: doc(school, 'members', uid, 'studentRefs', studentId),
  };
}

export async function linkParentStudent(
  school: DocumentReference,
  uid: string,
  studentId: string,
  reviewerUid: string,
  relationship: RelationshipChoice = legacyRelationship,
) {
  const db = school.firestore;
  const application = doc(school, 'parentApplications', uid);
  const member = doc(school, 'members', uid);
  const { grant, reference } = studentLink(school, uid, studentId);

  await runTransaction(db, async (transaction) => {
    const [applicationSnapshot, studentSnapshot, existingLink] =
      await Promise.all([
        transaction.get(application),
        transaction.get(doc(school, 'students', studentId)),
        transaction.get(reference),
      ]);
    const applicant = applicationSnapshot.data();
    const student = studentSnapshot.data();
    if (!applicant || !student)
      throw new Error('Parent or student is missing.');
    if (existingLink.exists()) return;
    if (applicant.status === 'pending') {
      transaction.set(member, {
        role: 'PARENT',
        active: true,
        displayName: applicant.displayName,
      });
      transaction.update(application, {
        status: 'linked',
        firstStudentId: studentId,
        reviewedAt: serverTimestamp(),
        reviewedBy: reviewerUid,
      });
    }
    transaction.set(grant, guardianGrant(relationship));
    transaction.set(reference, { studentId });
    writeManagementActivity(transaction, school, reviewerUid, {
      kind: 'parent-linked',
      subjectId: uid,
      name: applicant.displayName,
      relatedId: studentId,
      relatedName: studentName(student.displayName, student.preferredName),
    });
  });
}

export async function changeParentStudent(
  school: DocumentReference,
  actorUid: string,
  uid: string,
  studentId: string,
  replacementId?: string,
) {
  if (replacementId === studentId) throw new Error('Choose another student.');
  const current = studentLink(school, uid, studentId);
  const replacement = replacementId
    ? studentLink(school, uid, replacementId)
    : undefined;

  await runTransaction(school.firestore, async (transaction) => {
    const [
      oldLink,
      application,
      studentSnapshot,
      newLink,
      replacementSnapshot,
      oldGrant,
    ] = await Promise.all([
      transaction.get(current.reference),
      transaction.get(doc(school, 'parentApplications', uid)),
      transaction.get(doc(school, 'students', studentId)),
      replacement
        ? transaction.get(replacement.reference)
        : Promise.resolve(undefined),
      replacementId
        ? transaction.get(doc(school, 'students', replacementId))
        : Promise.resolve(undefined),
      transaction.get(current.grant),
    ]);
    const applicant = application.data();
    const student = studentSnapshot.data();
    const nextStudent = replacementSnapshot?.data();
    if (!applicant || !student)
      throw new Error('Parent or student is missing.');
    if (replacement && replacementId) {
      if (!oldLink.exists() && newLink?.exists()) return;
      if (!oldLink.exists() || newLink?.exists() || !nextStudent) {
        throw new Error('The student links changed before the replacement.');
      }
      // The replacement keeps the relationship of the link it replaces.
      transaction.set(
        replacement.grant,
        guardianGrant(parseRelationship(oldGrant.data() ?? {})),
      );
      transaction.set(replacement.reference, { studentId: replacementId });
    }
    if (!oldLink.exists()) return;
    transaction.delete(current.grant);
    transaction.delete(current.reference);
    writeManagementActivity(transaction, school, actorUid, {
      kind: replacementId ? 'parent-link-replaced' : 'parent-unlinked',
      subjectId: uid,
      name: applicant.displayName,
      relatedId: studentId,
      relatedName: studentName(student.displayName, student.preferredName),
      ...(replacementId &&
        nextStudent && {
          replacementId,
          replacementName: studentName(
            nextStudent.displayName,
            nextStudent.preferredName,
          ),
        }),
    });
  });
}
