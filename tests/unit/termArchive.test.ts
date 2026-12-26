import { expect, test } from 'vitest';
import {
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
