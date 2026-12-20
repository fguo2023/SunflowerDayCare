import { expect, test } from 'vitest';
import {
  formatTenure,
  tenureMonths,
} from '../../src/features/admin/studentTenure';

test('tenure counts whole months on the Pacific calendar', () => {
  const start = new Date('2025-09-15T16:00:00Z'); // Sep 15, 9:00 AM PT
  expect(tenureMonths(start, new Date('2025-10-14T16:00:00Z'))).toBe(0);
  expect(tenureMonths(start, new Date('2025-10-15T16:00:00Z'))).toBe(1);
  expect(tenureMonths(start, new Date('2027-02-20T16:00:00Z'))).toBe(17);
  // 11 PM PT on Oct 14 is already Oct 15 in UTC but still Oct 14 at school.
  expect(tenureMonths(start, new Date('2025-10-15T06:00:00Z'))).toBe(0);
  expect(tenureMonths(start, new Date('2025-01-01T00:00:00Z'))).toBe(0);
});

test('tenure reads as years and months', () => {
  expect(formatTenure(0, 'zh-CN')).toBe('不足1个月');
  expect(formatTenure(5, 'zh-CN')).toBe('5个月');
  expect(formatTenure(12, 'zh-CN')).toBe('1年');
  expect(formatTenure(17, 'zh-CN')).toBe('1年5个月');
  expect(formatTenure(0, 'en')).toBe('Under 1 month');
  expect(formatTenure(5, 'en')).toBe('5 mo');
  expect(formatTenure(17, 'en')).toBe('1 yr 5 mo');
});
