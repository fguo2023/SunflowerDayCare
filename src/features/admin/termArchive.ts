import { Timestamp } from 'firebase/firestore';
import type {
  StudentPeriodSummary,
  YearCounts,
  YearMonthRow,
} from '../attendance/periodReport';

/**
 * A term's archive file (owner, 2026-12-26): the same per-student summary
 * the term PDF is drawn from, plus (version 2) every dated document the
 * clearing deletes, downloaded with the PDF before clearing and kept by the
 * administrator. Opening it later redraws that term's PDF, and can write the
 * cleared documents back. It is made and read on this device only; the app
 * never uploads or stores the file itself.
 */
export type TermArchive = {
  kind: typeof archiveKind;
  version: 1 | 2;
  schoolName: string;
  startDate: string;
  endDate: string;
  createdAt: string;
  students: StudentPeriodSummary[];
  /** Version 2: the school, and the documents dated before this day. */
  schoolId?: string;
  clearedBefore?: string;
  documents?: ArchivedDocument[];
};

/** A document's path under the school and its fields, encoded as JSON. */
export type ArchivedDocument = { path: string; data: Record<string, unknown> };

const archiveKind = 'sunflower-connect-term-archive';
const countKeys: readonly (keyof YearCounts)[] = [
  'expected',
  'present',
  'regular',
  'weekend',
  'holiday',
  'absent',
  'leave',
];
const dayPattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Larger files are refused before they are read. */
export const maxArchiveBytes = 40 * 1024 * 1024;
const maxDocuments = 60_000;

// Document paths a restore may write, under the school.
const idPattern = '[A-Za-z0-9_-]{1,120}';
const day = '(?<day>\\d{4}-\\d{2}-\\d{2})';
const pathPatterns: readonly [RegExp, 'day' | 'endDate' | 'listDay'][] = [
  [
    new RegExp(
      `^(attendanceDays|attendanceArchives|displayAttendanceDays)/${day}$`,
    ),
    'day',
  ],
  [
    new RegExp(
      `^(attendanceDays|displayAttendanceDays|displayClockOutDays)/${day}/records/${idPattern}$`,
    ),
    'day',
  ],
  [
    new RegExp(`^pickupEstimateDays/${day}/(records|owners)/${idPattern}$`),
    'day',
  ],
  [
    new RegExp(
      `^(pickupReadyDays/${day}/records|dropoffEstimateDays/${day}/(records|times|owners|replies|seen)|pickupMessageDays/${day}/(records|owners|replies|seen))/${idPattern}$`,
    ),
    'day',
  ],
  [new RegExp(`^managementActivityDays/${day}/events/${idPattern}$`), 'day'],
  [
    new RegExp(
      `^attendanceArchives/${day}/(records|corrections|scheduledRecords|makeups)/${idPattern}$`,
    ),
    'day',
  ],
  [
    new RegExp(`^(studentLeaves|displayLeaves|leaveRequests)/${idPattern}$`),
    'endDate',
  ],
  [new RegExp(`^programEnrollments/${idPattern}$`), 'listDay'],
];

/** The day a document is dated by, when its path may be restored. */
export function archivedDocumentDay(document: ArchivedDocument) {
  for (const [pattern, by] of pathPatterns) {
    const match = pattern.exec(document.path);
    if (!match) continue;
    const value =
      by === 'day'
        ? match.groups?.day
        : by === 'endDate'
          ? document.data.endDate
          : document.data.day;
    return typeof value === 'string' && dayPattern.test(value)
      ? value
      : undefined;
  }
  return undefined;
}

// Timestamps are kept to the millisecond as { "$timestamp": ISO time }.
const timestampKey = '$timestamp';

export function encodeValue(value: unknown): unknown {
  if (value instanceof Timestamp)
    return { [timestampKey]: value.toDate().toISOString() };
  if (Array.isArray(value)) return value.map(encodeValue);
  // No other Firestore types (references, geopoints, bytes) are stored.
  if (
    value &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) !== Object.prototype
  )
    throw new Error('Unsupported field value.');
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, encodeValue(entry)]),
    );
  return value;
}

/** Undefined when the value holds anything a restore cannot write. */
export function decodeValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return undefined;
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string')
    return value.length <= 2000 ? value : undefined;
  if (Array.isArray(value)) {
    if (value.length > 200) return undefined;
    const items = value.map((item) => decodeValue(item, depth + 1));
    return items.includes(undefined) ? undefined : items;
  }
  if (isRecord(value)) {
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === timestampKey) {
      const at = Date.parse(String(value[timestampKey]));
      return Number.isFinite(at) ? Timestamp.fromMillis(at) : undefined;
    }
    if (keys.length > 100) return undefined;
    const entries = keys.map((key) => [
      key,
      decodeValue(value[key], depth + 1),
    ]);
    return entries.some(([, entry]) => entry === undefined)
      ? undefined
      : Object.fromEntries(entries);
  }
  return undefined;
}

export function createTermArchive(
  meta: { schoolName: string; startDate: string; endDate: string },
  students: StudentPeriodSummary[],
  now = new Date(),
  restore?: {
    schoolId: string;
    clearedBefore: string;
    documents: { path: string; data: Record<string, unknown> }[];
  },
): File {
  const archive: TermArchive = {
    kind: archiveKind,
    version: restore ? 2 : 1,
    ...meta,
    createdAt: now.toISOString(),
    students,
    ...(restore && {
      schoolId: restore.schoolId,
      clearedBefore: restore.clearedBefore,
      documents: restore.documents.map(({ path, data }) => ({
        path,
        data: encodeValue(data) as Record<string, unknown>,
      })),
    }),
  };
  return new File(
    [JSON.stringify(archive)],
    `sunflower-term-archive-${meta.startDate}-${meta.endDate}.json`,
    { type: 'application/json' },
  );
}

/** A term runs at most 18 months, about 550 days; a little room above. */
const termArchiveMaxDays = 600;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) >= 0 &&
  (value as number) <= termArchiveMaxDays;
const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;

function counts(value: unknown): YearCounts | undefined {
  if (!isRecord(value) || !countKeys.every((key) => isCount(value[key])))
    return undefined;
  return Object.fromEntries(
    countKeys.map((key) => [key, value[key]]),
  ) as YearCounts;
}

function days(value: unknown) {
  return Array.isArray(value) &&
    value.length <= termArchiveMaxDays &&
    value.every((day) => typeof day === 'string' && dayPattern.test(day))
    ? (value as string[])
    : undefined;
}

function student(value: unknown): StudentPeriodSummary | undefined {
  if (!isRecord(value)) return undefined;
  const { id, name, group, active } = value;
  const totals = counts(value.totals);
  const absentDates = days(value.absentDates);
  const leaveDates = days(value.leaveDates);
  if (
    !isText(id, 200) ||
    !isText(name, 200) ||
    (group !== undefined && group !== 'regular' && group !== 'weekend') ||
    typeof active !== 'boolean' ||
    !totals ||
    !absentDates ||
    !leaveDates ||
    !Array.isArray(value.months) ||
    value.months.length > 24
  )
    return undefined;
  const months: YearMonthRow[] = [];
  for (const row of value.months) {
    const rowCounts = counts(row);
    if (!rowCounts || !isRecord(row) || typeof row.month !== 'string')
      return undefined;
    if (!monthPattern.test(row.month)) return undefined;
    months.push({ month: row.month, ...rowCounts });
  }
  return {
    id,
    name,
    ...(group && { group }),
    active,
    months,
    totals,
    absentDates,
    leaveDates,
  };
}

/** Reads an archive file's text; undefined when it is not a valid archive. */
export function parseTermArchive(text: string): TermArchive | undefined {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (
    !isRecord(data) ||
    data.kind !== archiveKind ||
    (data.version !== 1 && data.version !== 2) ||
    !isText(data.schoolName, 200) ||
    typeof data.startDate !== 'string' ||
    typeof data.endDate !== 'string' ||
    !dayPattern.test(data.startDate) ||
    !dayPattern.test(data.endDate) ||
    data.startDate > data.endDate ||
    typeof data.createdAt !== 'string' ||
    !Array.isArray(data.students) ||
    data.students.length > 2000
  )
    return undefined;
  const students: StudentPeriodSummary[] = [];
  for (const entry of data.students) {
    const parsed = student(entry);
    if (!parsed) return undefined;
    students.push(parsed);
  }
  let restore: Pick<TermArchive, 'schoolId' | 'clearedBefore' | 'documents'> =
    {};
  if (data.version === 2) {
    const { clearedBefore, schoolId } = data;
    if (
      typeof schoolId !== 'string' ||
      !/^[A-Za-z0-9_-]{1,120}$/.test(schoolId) ||
      typeof clearedBefore !== 'string' ||
      !dayPattern.test(clearedBefore) ||
      !Array.isArray(data.documents) ||
      data.documents.length > maxDocuments
    )
      return undefined;
    const documents: ArchivedDocument[] = [];
    const paths = new Set<string>();
    for (const entry of data.documents) {
      if (!isRecord(entry) || typeof entry.path !== 'string') return undefined;
      if (!isRecord(entry.data) || paths.has(entry.path)) return undefined;
      const document = { path: entry.path, data: entry.data };
      // Every document is dated before the day the archive was cleared to.
      const dated = archivedDocumentDay(document);
      if (!dated || dated >= clearedBefore) return undefined;
      if (decodeValue(entry.data) === undefined) return undefined;
      paths.add(entry.path);
      documents.push(document);
    }
    restore = { schoolId, clearedBefore, documents };
  }
  return {
    kind: archiveKind,
    version: data.version,
    schoolName: data.schoolName,
    startDate: data.startDate,
    endDate: data.endDate,
    createdAt: data.createdAt,
    students,
    ...restore,
  };
}

/**
 * The records a restore writes, with the day each is dated by, decoded for
 * Firestore. Undefined for an archive without records (version 1).
 */
export function archiveRestoreInput(archive: TermArchive) {
  const { schoolId, clearedBefore, documents } = archive;
  if (!schoolId || !clearedBefore || !documents?.length) return undefined;
  return {
    schoolId,
    clearedBefore,
    documents: documents.map((document) => ({
      path: document.path,
      day: archivedDocumentDay(document)!,
      data: decodeValue(document.data) as Record<string, unknown>,
    })),
  };
}
