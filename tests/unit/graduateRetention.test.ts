import { Timestamp } from 'firebase/firestore';
import { expect, test } from 'vitest';
import {
  graduateRetentionCutoff,
  graduateRetentionExpired,
  graduationDay,
} from '../../src/features/admin/graduateRetention';

test('a graduate record expires on the tenth anniversary of the graduation day', () => {
  expect(graduateRetentionCutoff('2026-12-20')).toBe('2016-12-20');
  expect(graduateRetentionExpired('2016-12-20', '2026-12-20')).toBe(true);
  expect(graduateRetentionExpired('2016-12-21', '2026-12-20')).toBe(false);
  expect(graduateRetentionExpired('2014-06-01', '2026-12-20')).toBe(true);
  expect(graduateRetentionExpired(undefined, '2026-12-20')).toBe(false);
});

test('the chosen graduation day wins over the recorded time', () => {
  // 2016-06-21 02:00 UTC is still June 20 in Los Angeles.
  const graduatedAt = Timestamp.fromDate(new Date('2016-06-21T02:00:00Z'));
  expect(graduationDay({ graduatedOn: '2016-06-12', graduatedAt })).toBe(
    '2016-06-12',
  );
  expect(graduationDay({ graduatedAt })).toBe('2016-06-20');
  expect(graduationDay({})).toBeUndefined();
});
