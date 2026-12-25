import { describe, expect, test } from 'vitest';
import {
  lastLeaveDay,
  leaveProblem,
  leaveReviewStart,
  leavesForReview,
  leaveRetentionCutoff,
  leaveRetentionExpired,
  leaveWindow,
  studentsOnLeave,
} from '../../src/features/attendance/studentLeaves';

const today = '2026-12-20';

describe('student leave', () => {
  test('early return preserves the preceding calendar day across months and leap years', () => {
    expect(lastLeaveDay(today, today)).toBe('2026-12-19');
    expect(lastLeaveDay('2027-01-01', today)).toBe('2026-12-31');
    expect(lastLeaveDay('2028-03-01', today)).toBe('2028-02-29');
    expect(lastLeaveDay('2027-02-29', today)).toBeUndefined();
    expect(lastLeaveDay('2026-12-19', today)).toBeUndefined();
    expect(lastLeaveDay('', today)).toBeUndefined();
  });

  test('the review starts on day 30 including weekends and stops on return', () => {
    const leave = {
      id: 'l',
      studentId: 'a',
      startDate: '2028-02-01',
      endDate: '2028-03-31',
    };
    expect(leaveReviewStart('2028-03-01')).toBe('2028-02-01');
    expect(leavesForReview([leave], '2028-02-29').size).toBe(0);
    expect(leavesForReview([leave], '2028-03-01').has('a')).toBe(true);
    expect(leavesForReview([leave], '2028-04-01').size).toBe(0);
  });

  test('review joins consecutive and overlapping leave without counting gaps or future days', () => {
    const range = (studentId: string, startDate: string, endDate: string) => ({
      id: startDate,
      studentId,
      startDate,
      endDate,
    });
    const records = [
      range('a', '2026-11-21', '2026-12-01'),
      range('b', '2026-11-20', '2026-11-30'),
      range('b', '2026-12-02', '2027-01-01'),
      range('a', '2026-12-02', '2026-12-22'),
      range('a', '2026-12-11', '2026-12-24'),
      range('c', '2026-12-01', '2027-02-01'),
    ];
    expect([...leavesForReview(records, today)]).toEqual(['a']);
  });

  test('ended leave is kept a year after its last day', () => {
    expect(leaveRetentionCutoff(today)).toBe('2025-12-20');
    const leave = { id: 'l', studentId: 'k', startDate: '2025-12-01' };
    expect(
      leaveRetentionExpired({ ...leave, endDate: '2025-12-20' }, today),
    ).toBe(true);
    expect(
      leaveRetentionExpired({ ...leave, endDate: '2025-12-21' }, today),
    ).toBe(false);
  });

  test('the window runs from 60 days back to one year ahead', () => {
    expect(leaveWindow(today)).toEqual({
      earliest: '2026-10-21',
      latest: '2027-12-20',
    });
  });

  test('drafts are checked before saving', () => {
    const draft = { startDate: today, endDate: today, reason: '' };
    expect(leaveProblem(draft, today)).toBeUndefined();
    expect(leaveProblem({ ...draft, endDate: '' }, today)).toBe('dates');
    expect(leaveProblem({ ...draft, endDate: '2026-12-19' }, today)).toBe(
      'order',
    );
    expect(leaveProblem({ ...draft, startDate: '2026-10-20' }, today)).toBe(
      'range',
    );
    expect(leaveProblem({ ...draft, endDate: '2027-12-21' }, today)).toBe(
      'range',
    );
    expect(leaveProblem({ ...draft, reason: 'x'.repeat(201) }, today)).toBe(
      'reason',
    );
  });

  test('a multi-day leave covers each day in its range', () => {
    const leaves = [
      {
        id: '1',
        studentId: 'a',
        startDate: '2026-12-18',
        endDate: '2026-12-22',
      },
      {
        id: '2',
        studentId: 'b',
        startDate: '2026-12-21',
        endDate: '2026-12-21',
      },
    ];
    expect([...studentsOnLeave(leaves, '2026-12-20')]).toEqual(['a']);
    expect([...studentsOnLeave(leaves, '2026-12-21')].sort()).toEqual([
      'a',
      'b',
    ]);
    expect(studentsOnLeave(leaves, '2026-12-23').size).toBe(0);
  });
});
