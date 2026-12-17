import { expect, test } from 'vitest';
import {
  formatUsPhone,
  formatUsPhoneForDisplay,
  limitUsPhoneInput,
} from '../../src/features/pickup/PhoneInput';

test('formats US phone input without silently truncating extra digits', () => {
  expect(formatUsPhone('123')).toBe('123');
  expect(formatUsPhone('1234567')).toBe('123-456-7');
  expect(formatUsPhone('1234567890')).toBe('123-456-7890');
  expect(formatUsPhone('+1 (234) 567-8901')).toBe('234-567-8901');
  expect(formatUsPhone('234567890123')).toBe('234-567-890123');
});

test('limits phone input without silently truncating pasted digits', () => {
  expect(limitUsPhoneInput('1233451234', '')).toEqual({
    value: '123-345-1234',
    limited: false,
  });
  expect(limitUsPhoneInput('123-345-12345', '123-345-1234')).toEqual({
    value: '123-345-1234',
    limited: true,
  });
  expect(limitUsPhoneInput('12334512345', '')).toEqual({
    value: '',
    limited: true,
  });
  expect(limitUsPhoneInput('12334512345', '123345123456')).toEqual({
    value: '12334512345',
    limited: true,
  });
});

test('formats valid stored US numbers for display without hiding invalid data', () => {
  expect(formatUsPhoneForDisplay('1233451234')).toBe('123-345-1234');
  expect(formatUsPhoneForDisplay('123-345-1234')).toBe('123-345-1234');
  expect(formatUsPhoneForDisplay('+1 (123) 345-1234')).toBe('123-345-1234');
  expect(formatUsPhoneForDisplay('1233451234 ext 56')).toBeUndefined();
  expect(formatUsPhoneForDisplay('123345123')).toBeUndefined();
  expect(formatUsPhoneForDisplay('12334512345')).toBe('233-451-2345');
  expect(formatUsPhoneForDisplay('22334512345')).toBeUndefined();
});
