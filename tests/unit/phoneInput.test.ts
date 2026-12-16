import { expect, test } from 'vitest';
import { formatUsPhone } from '../../src/features/pickup/PhoneInput';

test('formats US phone input without silently truncating extra digits', () => {
  expect(formatUsPhone('123')).toBe('123');
  expect(formatUsPhone('1234567')).toBe('123-456-7');
  expect(formatUsPhone('1234567890')).toBe('123-456-7890');
  expect(formatUsPhone('+1 (234) 567-8901')).toBe('234-567-8901');
  expect(formatUsPhone('234567890123')).toBe('234-567-890123');
});
