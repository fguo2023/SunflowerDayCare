import {
  collection,
  doc,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
} from 'firebase/firestore';
import { shiftDay } from '../admin/schoolTerm';
import { boardCutoff, type BoardWindow } from './boardRetention';

/**
 * The announcement board and daily reports (owner, 2026-12-28): the
 * administrator posts announcements of up to 600 characters to every parent;
 * teachers and administrators may write up to two notes of up to 200
 * characters per child per day, read by their guardians. Notes are kept
 * for seven calendar days and announcements for fourteen, including today.
 */
export const maxAnnouncementLength = 600;
export const maxEvaluationLength = 200;

/** School dates in the retention window, starting with today. */
export function recentBoardDays(
  today: string,
  part: BoardWindow = 'evaluations',
) {
  const cutoff = boardCutoff(today, part);
  const days: string[] = [];
  for (let day = today; day >= cutoff; day = shiftDay(day, -1)) days.push(day);
  return days;
}

export type Announcement = {
  id: string;
  text: string;
  day: string;
  createdAt: number;
  updatedAt: number;
};

export type Evaluation = {
  /** The document id: `${day}_${studentId}`, or with `_2` for the second. */
  id: string;
  studentId: string;
  day: string;
  text: string;
  editedByAdmin?: boolean;
  createdAt: number;
  updatedAt: number;
  /** Who wrote it (owner, 2026-12-28): their account, role and member name. */
  authorUid: string;
  authorRole: 'ADMIN' | 'TEACHER';
  authorName: string;
};

/** At most two teacher notes per child per day (owner, 2026-12-28). */
export const maxNotesPerDay = 2;

/** A child already has today's two notes, or the note was changed. */
export class AlreadyEvaluatedError extends Error {
  constructor() {
    super('This child already has two notes today.');
  }
}

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

export const validAnnouncement = (text: string) =>
  text.trim().length > 0 && text.length <= maxAnnouncementLength;

export const validEvaluation = (text: string) =>
  text.trim().length > 0 && text.length <= maxEvaluationLength;

function parseAnnouncement(
  id: string,
  data: DocumentData | undefined,
): Announcement | null {
  const { text, day, createdAt, updatedAt } = data ?? {};
  return typeof text === 'string' &&
    validAnnouncement(text) &&
    typeof day === 'string' &&
    dayPattern.test(day) &&
    createdAt instanceof Timestamp &&
    updatedAt instanceof Timestamp
    ? {
        id,
        text,
        day,
        createdAt: createdAt.toMillis(),
        updatedAt: updatedAt.toMillis(),
      }
    : null;
}

function parseEvaluation(
  id: string,
  data: DocumentData | undefined,
): Evaluation | null {
  const {
    studentId,
    day,
    text,
    createdAt,
    updatedAt,
    authorUid,
    authorRole,
    authorName,
  } = data ?? {};
  return typeof studentId === 'string' &&
    typeof day === 'string' &&
    dayPattern.test(day) &&
    typeof text === 'string' &&
    validEvaluation(text) &&
    evaluationIds(day, studentId).includes(id) &&
    createdAt instanceof Timestamp &&
    updatedAt instanceof Timestamp &&
    typeof authorUid === 'string' &&
    (authorRole === 'ADMIN' || authorRole === 'TEACHER') &&
    typeof authorName === 'string'
    ? {
        id,
        studentId,
        day,
        text,
        createdAt: createdAt.toMillis(),
        updatedAt: updatedAt.toMillis(),
        editedByAdmin:
          typeof data?.updatedBy === 'string' && data.updatedBy !== authorUid,
        authorUid,
        authorRole,
        authorName,
      }
    : null;
}

/** Newest first. */
const byNewest = (a: Announcement, b: Announcement) =>
  b.createdAt - a.createdAt || a.id.localeCompare(b.id);

/** Only administrators can read more than seven school dates. */
export function watchAnnouncements(
  school: DocumentReference,
  today: string,
  audience: 'admin' | 'teacher' | 'parent',
  onAnnouncements: (announcements: Announcement[]) => void,
  onError: () => void,
) {
  const constraint =
    audience !== 'admin'
      ? where('day', 'in', recentBoardDays(today, 'readerAnnouncements'))
      : where('day', '>=', boardCutoff(today, 'announcements'));
  return onSnapshot(
    query(collection(school, 'announcements'), constraint),
    { includeMetadataChanges: true },
    (snapshot) => {
      // Only what the server has confirmed is shown.
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)
        return;
      onAnnouncements(
        snapshot.docs
          .flatMap((entry) => {
            const announcement = parseAnnouncement(entry.id, entry.data());
            return announcement && announcement.day <= today
              ? [announcement]
              : [];
          })
          .sort(byNewest),
      );
    },
    onError,
  );
}

/**
 * The administrator posts today. A transaction, so nothing waits offline
 * and the call resolves only once the server has it.
 */
export async function publishAnnouncement(
  school: DocumentReference,
  today: string,
  actorUid: string,
  text: string,
) {
  if (!validAnnouncement(text)) throw new RangeError('Invalid announcement.');
  const entry = doc(collection(school, 'announcements'));
  await runTransaction(school.firestore, async (transaction) => {
    transaction.set(entry, {
      text,
      day: today,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: actorUid,
      updatedBy: actorUid,
    });
  });
  return entry.id;
}

export async function updateAnnouncement(
  school: DocumentReference,
  id: string,
  actorUid: string,
  text: string,
) {
  if (!validAnnouncement(text)) throw new RangeError('Invalid announcement.');
  const entry = doc(school, 'announcements', id);
  await runTransaction(school.firestore, async (transaction) => {
    const current = await transaction.get(entry);
    if (!current.exists()) throw new Error('The announcement was deleted.');
    transaction.update(entry, {
      text,
      updatedAt: serverTimestamp(),
      updatedBy: actorUid,
    });
  });
}

export async function deleteAnnouncement(
  school: DocumentReference,
  id: string,
) {
  const entry = doc(school, 'announcements', id);
  await runTransaction(school.firestore, async (transaction) => {
    transaction.delete(entry);
  });
}

/** A child's two note ids for a day: the first keeps the original form. */
export const evaluationIds = (day: string, studentId: string) => [
  `${day}_${studentId}`,
  `${day}_${studentId}_2`,
];

export const evaluationId = (day: string, studentId: string) =>
  evaluationIds(day, studentId)[0];

export function evaluationDocument(
  school: DocumentReference,
  day: string,
  studentId: string,
  id = evaluationId(day, studentId),
) {
  return doc(school, 'evaluations', id);
}

/** One child's notes, oldest first. */
export const notesOf = (
  evaluations: ReadonlyMap<string, Evaluation> | undefined,
  studentId: string,
) =>
  [...(evaluations?.values() ?? [])]
    .filter((note) => note.studentId === studentId)
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

/** Staff: today's notes, or the earlier retained days', by document id. */
export function watchStaffEvaluations(
  school: DocumentReference,
  today: string,
  onEvaluations: (evaluations: ReadonlyMap<string, Evaluation>) => void,
  onError: () => void,
  history = false,
) {
  const entries = collection(school, 'evaluations');
  // The rules require an explicit set of dates for history queries.
  const dayFilter = history
    ? where('day', 'in', recentBoardDays(today).slice(1))
    : where('day', '==', today);
  const reports = query(entries, dayFilter);
  return onSnapshot(
    reports,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)
        return;
      const evaluations = new Map<string, Evaluation>();
      for (const entry of snapshot.docs) {
        const evaluation = parseEvaluation(entry.id, entry.data());
        if (evaluation && (!history || evaluation.day < today))
          evaluations.set(entry.id, evaluation);
      }
      onEvaluations(evaluations);
    },
    onError,
  );
}

/** Creation and editing use distinct transaction preconditions. A stale
 * editor cannot recreate a deleted note or overwrite another writer's work.
 * A new note takes the child's first free place of two that day. */
export async function saveEvaluation(
  school: DocumentReference,
  day: string,
  studentId: string,
  actorUid: string,
  text: string,
  original?: Evaluation,
) {
  const trimmed = text.trim();
  if (!validEvaluation(trimmed)) throw new RangeError('Invalid report.');
  const member = doc(school, 'members', actorUid);
  await runTransaction(school.firestore, async (transaction) => {
    if (original) {
      const entry = evaluationDocument(school, day, studentId, original.id);
      const [current, account] = await Promise.all([
        transaction.get(entry),
        transaction.get(member),
      ]);
      if (
        !current.exists() ||
        current.get('updatedAt').toMillis() !== original.updatedAt
      )
        throw new Error('Report changed.');
      if (
        current.get('authorUid') !== actorUid &&
        account.get('role') !== 'ADMIN'
      )
        throw new Error('Only its author or an administrator changes it.');
      transaction.update(entry, {
        text: trimmed,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });
      return;
    }
    const places = evaluationIds(day, studentId).map((id) =>
      evaluationDocument(school, day, studentId, id),
    );
    const [account, ...current] = await Promise.all([
      transaction.get(member),
      ...places.map((place) => transaction.get(place)),
    ]);
    const free = places.find((_, index) => !current[index].exists());
    if (!free) throw new AlreadyEvaluatedError();
    const role: unknown = account.get('role');
    const name: unknown = account.get('displayName');
    if (role !== 'ADMIN' && role !== 'TEACHER')
      throw new Error('Only staff write reports.');
    transaction.set(free, {
      studentId,
      day,
      text: trimmed,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      authorUid: actorUid,
      authorRole: role,
      authorName: typeof name === 'string' ? name : '',
    });
  });
}

/** Require the version that was shown when confirming deletion. */
export async function deleteEvaluation(
  school: DocumentReference,
  original: Evaluation,
) {
  const entry = evaluationDocument(
    school,
    original.day,
    original.studentId,
    original.id,
  );
  await runTransaction(school.firestore, async (transaction) => {
    const current = await transaction.get(entry);
    if (!current.exists()) return;
    if (current.get('updatedAt').toMillis() !== original.updatedAt)
      throw new Error('Report changed.');
    transaction.delete(entry);
  });
}

/** A guardian reads two known document slots per day for each child.
 * Individual reads enforce the grant and date on the server without a
 * collection query or a composite index. */
export function watchChildEvaluations(
  school: DocumentReference,
  today: string,
  studentIds: readonly string[],
  onEvaluations: (evaluations: Evaluation[]) => void,
  onError: () => void,
) {
  const days = recentBoardDays(today);
  const slots = studentIds.flatMap((studentId) =>
    days.flatMap((day) =>
      evaluationIds(day, studentId).map((id) => ({ id, day, studentId })),
    ),
  );
  const found = new Map<string, Evaluation | null>();
  const publish = () => {
    if (found.size < slots.length) return;
    onEvaluations(
      [...found.values()]
        .filter((item): item is Evaluation => item !== null)
        .sort(
          (a, b) =>
            b.day.localeCompare(a.day) ||
            b.createdAt - a.createdAt ||
            a.id.localeCompare(b.id),
        ),
    );
  };
  const stops = slots.map(({ id, day, studentId }) =>
    onSnapshot(
      doc(school, 'evaluations', id),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)
          return;
        const note = parseEvaluation(id, snapshot.data());
        found.set(
          id,
          note && note.studentId === studentId && note.day === day
            ? note
            : null,
        );
        publish();
      },
      onError,
    ),
  );
  if (slots.length === 0) onEvaluations([]);
  return () => {
    for (const stop of stops) stop();
  };
}

/** Administrator visits back up the scheduled cleanup. */
export async function clearExpiredBoard(
  school: DocumentReference,
  today: string,
) {
  for (const part of ['evaluations', 'announcements'] as const) {
    const cutoff = boardCutoff(today, part);
    const old = await getDocsFromServer(
      query(collection(school, part), where('day', '<', cutoff)),
    );
    for (let start = 0; start < old.docs.length; start += 400) {
      const batch = writeBatch(school.firestore);
      for (const entry of old.docs.slice(start, start + 400))
        batch.delete(entry.ref);
      await batch.commit();
    }
  }
}
