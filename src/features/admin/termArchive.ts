import type {
  StudentPeriodSummary,
  YearCounts,
  YearMonthRow,
} from '../attendance/periodReport';

/**
 * A term's archive file (owner, 2026-12-26): the same per-student summary
 * the term PDF is drawn from, downloaded with the PDF before clearing and
 * kept by the administrator. Opening it later redraws that term's PDF. It is
 * made and read on this device only; the app never uploads or stores it.
 */
export type TermArchive = {
  kind: typeof archiveKind;
  version: 1;
  schoolName: string;
  startDate: string;
  endDate: string;
  createdAt: string;
  students: StudentPeriodSummary[];
};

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
export const maxArchiveBytes = 5 * 1024 * 1024;

export function createTermArchive(
  meta: { schoolName: string; startDate: string; endDate: string },
  students: StudentPeriodSummary[],
  now = new Date(),
): File {
  const archive: TermArchive = {
    kind: archiveKind,
    version: 1,
    ...meta,
    createdAt: now.toISOString(),
    students,
  };
  return new File(
    [JSON.stringify(archive)],
    `sunflower-term-archive-${meta.startDate}-${meta.endDate}.json`,
    { type: 'application/json' },
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 400;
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
    value.length <= 400 &&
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
    data.version !== 1 ||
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
  return {
    kind: archiveKind,
    version: 1,
    schoolName: data.schoolName,
    startDate: data.startDate,
    endDate: data.endDate,
    createdAt: data.createdAt,
    students,
  };
}
