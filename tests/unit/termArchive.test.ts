import { Timestamp } from 'firebase/firestore';
import { expect, test } from 'vitest';
import {
  archiveRestoreInput,
  createTermArchive,
  parseTermArchive,
} from '../../src/features/admin/termArchive';
import type { StudentPeriodSummary } from '../../src/features/attendance/periodReport';

const counts = {
  expected: 3,
  present: 1,
  regular: 1,
  weekend: 0,
  holiday: 0,
  absent: 1,
  leave: 1,
};
const students: StudentPeriodSummary[] = [
  {
    id: 'a',
    name: 'Sample A',
    group: 'regular',
    active: true,
    months: [{ month: '2026-09', ...counts }],
    totals: counts,
    absentDates: ['2026-09-02'],
    leaveDates: ['2026-09-03'],
  },
];
const meta = {
  schoolName: 'Sample School',
  startDate: '2026-09-01',
  endDate: '2027-08-31',
};

test('a term archive file reads back to the same summaries', async () => {
  const file = createTermArchive(
    meta,
    students,
    new Date('2026-12-26T00:00:00Z'),
  );
  expect(file.name).toBe('sunflower-term-archive-2026-09-01-2027-08-31.json');
  const archive = parseTermArchive(await file.text());
  expect(archive).toMatchObject({ ...meta, version: 1, students });
});

test('other files and tampered archives are refused', async () => {
  expect(parseTermArchive('not json')).toBeUndefined();
  expect(parseTermArchive('{"kind":"other"}')).toBeUndefined();
  const good = JSON.parse(await createTermArchive(meta, students).text());
  const bad = (change: (value: typeof good) => void) => {
    const copy = structuredClone(good);
    change(copy);
    return parseTermArchive(JSON.stringify(copy));
  };
  expect(
    bad((value) => (value.students[0].totals.absent = -1)),
  ).toBeUndefined();
  expect(
    bad((value) => (value.students[0].leaveDates = ['tomorrow'])),
  ).toBeUndefined();
  expect(bad((value) => (value.startDate = '2028-01-01'))).toBeUndefined();
  expect(bad((value) => (value.students[0].group = 'evening'))).toBeUndefined();
  expect(bad((value) => (value.version = 2))).toBeUndefined();
});

const restore = {
  schoolId: 'school-01',
  clearedBefore: '2026-12-26',
  documents: [
    { path: 'attendanceDays/2026-09-02', data: { day: '2026-09-02' } },
    {
      path: 'attendanceArchives/2026-09-02/records/student-a',
      data: {
        status: 'present',
        at: Timestamp.fromMillis(Date.parse('2026-09-02T16:00:00.123Z')),
        tags: ['a', 1, null, { nested: true }],
      },
    },
    {
      path: 'studentLeaves/leave-1',
      data: { startDate: '2026-09-01', endDate: '2026-09-03' },
    },
    { path: 'programEnrollments/enrol-1', data: { day: '2026-10-03' } },
  ],
};

async function v2(documents: unknown[], extra: Record<string, unknown> = {}) {
  const file = createTermArchive(meta, students, new Date(), restore);
  const data = JSON.parse(await file.text());
  return JSON.stringify({ ...data, documents, ...extra });
}

test('a version 2 archive keeps the records, with their timestamps', async () => {
  const file = createTermArchive(meta, students, new Date(), restore);
  const archive = parseTermArchive(await file.text());
  expect(archive?.version).toBe(2);
  const input = archive && archiveRestoreInput(archive);
  expect(input?.schoolId).toBe('school-01');
  expect(input?.documents.map(({ day }) => day)).toEqual([
    '2026-09-02',
    '2026-09-02',
    '2026-09-03',
    '2026-10-03',
  ]);
  const record = input?.documents[1].data;
  expect(record?.at).toBeInstanceOf(Timestamp);
  expect((record?.at as Timestamp).toMillis()).toBe(
    Date.parse('2026-09-02T16:00:00.123Z'),
  );
  expect(record?.tags).toEqual(['a', 1, null, { nested: true }]);
});

test('a version 2 archive only holds clearable records before its day', async () => {
  const base = JSON.parse(await v2(restore.documents)).documents;
  // Each of these is refused.
  for (const documents of [
    [{ path: 'students/a', data: {} }],
    [{ path: 'memberships/x', data: { day: '2026-09-01' } }],
    [{ path: 'attendanceDays/2026-12-26', data: {} }],
    [{ path: 'attendanceDays/2026-09-02/other/a', data: {} }],
    [{ path: 'studentLeaves/leave-2', data: { endDate: '2027-01-01' } }],
    [{ path: 'studentLeaves/leave-2', data: {} }],
    [{ path: 'leaveRequests/a/b', data: { endDate: '2026-09-01' } }],
    [{ path: '../attendanceDays/2026-09-02', data: {} }],
    [{ path: 'attendanceDays/2026-09-02', data: { at: { $timestamp: 'x' } } }],
    [base[0], base[0]],
  ])
    expect(parseTermArchive(await v2(documents))).toBeUndefined();
  expect(
    parseTermArchive(await v2(base, { schoolId: 'bad/id' })),
  ).toBeUndefined();
  expect(parseTermArchive(await v2(base))).toBeDefined();
});
