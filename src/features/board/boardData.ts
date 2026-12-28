import {
  collection,
  doc,
  getDocs,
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

/**
 * The announcement board and daily reports (owner, 2026-12-28): the
 * administrator posts announcements of up to 600 characters to every parent;
 * teachers and administrators may write one report of up to 200 characters
 * per child per day, read by that child's guardians. Both are kept five days
 * (today and the four before). Spark has no TTL, so staff clients delete
 * what is older, and every client shows only those five days.
 */
export const maxAnnouncementLength = 600;
export const maxEvaluationLength = 200;
export const boardDays = 5;

export const boardCutoff = (today: string) => shiftDay(today, 1 - boardDays);

/** Today first, then the four days before it. */
export const recentBoardDays = (today: string) =>
  Array.from({ length: boardDays }, (_, index) => shiftDay(today, -index));

export type Announcement = {
  id: string;
  text: string;
  day: string;
  createdAt: number;
  updatedAt: number;
};

export type Evaluation = {
  studentId: string;
  day: string;
  text: string;
  updatedAt: number;
};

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

function parseEvaluation(data: DocumentData | undefined): Evaluation | null {
  const { studentId, day, text, updatedAt } = data ?? {};
  return typeof studentId === 'string' &&
    typeof day === 'string' &&
    dayPattern.test(day) &&
    typeof text === 'string' &&
    validEvaluation(text) &&
    updatedAt instanceof Timestamp
    ? { studentId, day, text, updatedAt: updatedAt.toMillis() }
    : null;
}

/** Newest first. */
const byNewest = (a: Announcement, b: Announcement) =>
  b.createdAt - a.createdAt || a.id.localeCompare(b.id);

/** Staff and approved parents: the last five days' announcements. */
export function watchAnnouncements(
  school: DocumentReference,
  today: string,
  onAnnouncements: (announcements: Announcement[]) => void,
  onError: () => void,
) {
  const cutoff = boardCutoff(today);
  return onSnapshot(
    // One range on one field: the automatic index serves it.
    query(collection(school, 'announcements'), where('day', '>=', cutoff)),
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

export const evaluationId = (day: string, studentId: string) =>
  `${day}_${studentId}`;

export function evaluationDocument(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  return doc(school, 'evaluations', evaluationId(day, studentId));
}

/** Staff: today's reports by student. */
export function watchTodayEvaluations(
  school: DocumentReference,
  today: string,
  onEvaluations: (evaluations: ReadonlyMap<string, Evaluation>) => void,
  onError: () => void,
) {
  return onSnapshot(
    query(collection(school, 'evaluations'), where('day', '==', today)),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)
        return;
      const evaluations = new Map<string, Evaluation>();
      for (const entry of snapshot.docs) {
        const evaluation = parseEvaluation(entry.data());
        if (
          evaluation &&
          entry.id === evaluationId(evaluation.day, evaluation.studentId)
        )
          evaluations.set(evaluation.studentId, evaluation);
      }
      onEvaluations(evaluations);
    },
    onError,
  );
}

/**
 * Teachers and administrators write, change or (with empty text) delete
 * today's report for a child. Resolves once the server has it.
 */
export async function saveEvaluation(
  school: DocumentReference,
  today: string,
  studentId: string,
  actorUid: string,
  text: string,
) {
  const trimmed = text.trim();
  if (trimmed && !validEvaluation(trimmed))
    throw new RangeError('Invalid report.');
  const entry = evaluationDocument(school, today, studentId);
  await runTransaction(school.firestore, async (transaction) => {
    if (!trimmed) {
      transaction.delete(entry);
      return;
    }
    transaction.set(entry, {
      studentId,
      day: today,
      text: trimmed,
      updatedAt: serverTimestamp(),
      updatedBy: actorUid,
    });
  });
}

/**
 * A guardian: the last five days' reports for each of their children, one
 * document listener per child and day (parents cannot list the reports).
 */
export function watchChildEvaluations(
  school: DocumentReference,
  today: string,
  studentIds: readonly string[],
  onEvaluations: (evaluations: Evaluation[]) => void,
  onError: () => void,
) {
  const found = new Map<string, Evaluation | null>();
  const keys = studentIds.flatMap((studentId) =>
    recentBoardDays(today).map((day) => evaluationId(day, studentId)),
  );
  const publish = () => {
    if (found.size < keys.length) return;
    onEvaluations(
      [...found.values()]
        .filter((evaluation): evaluation is Evaluation => evaluation !== null)
        .sort(
          (a, b) =>
            b.day.localeCompare(a.day) ||
            a.studentId.localeCompare(b.studentId),
        ),
    );
  };
  const stops = keys.map((key) =>
    onSnapshot(
      doc(school, 'evaluations', key),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.fromCache) return;
        const evaluation = parseEvaluation(snapshot.data());
        found.set(
          key,
          evaluation &&
            evaluationId(evaluation.day, evaluation.studentId) === key
            ? evaluation
            : null,
        );
        publish();
      },
      onError,
    ),
  );
  if (keys.length === 0) onEvaluations([]);
  return () => {
    for (const stop of stops) stop();
  };
}

/**
 * Staff remove what is older than five days. The administrator removes
 * announcements; teachers and administrators remove reports. Failures are
 * ignored: the next visit tries again, and no client shows the old ones.
 */
export async function clearExpiredBoard(
  school: DocumentReference,
  today: string,
  announcements: boolean,
) {
  const cutoff = boardCutoff(today);
  const parts = announcements
    ? (['evaluations', 'announcements'] as const)
    : (['evaluations'] as const);
  for (const part of parts) {
    const old = await getDocs(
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
