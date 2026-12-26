import { expect, test } from 'vitest';
import { studentsNotCheckedIn } from '../../src/features/attendance/EmulatorAttendanceReports';

const students = [
  { id: 'came', name: 'Came' },
  { id: 'forgot', name: 'Forgot' },
  { id: 'leave', name: 'Leave' },
  { id: 'weekend', name: 'Weekend' },
  { id: 'gone', name: 'Gone', active: false },
];
const expectedOn = (id: string) => id !== 'weekend';
const onLeave = (id: string) => id === 'leave';

test('saving warns about expected students with no check-in, not leave or other programs', () => {
  const { expected, missing } = studentsNotCheckedIn(
    students,
    ['came'],
    '2026-12-25',
    expectedOn,
    onLeave,
  );
  expect(expected.map(({ id }) => id)).toEqual(['came', 'forgot']);
  expect(missing).toEqual(['Forgot']);
});

test('when nobody was checked in, every expected student is listed', () => {
  const { expected, missing } = studentsNotCheckedIn(
    students,
    [],
    '2026-12-25',
    expectedOn,
    onLeave,
  );
  expect(missing).toHaveLength(expected.length);
  expect(missing).toEqual(['Came', 'Forgot']);
});
