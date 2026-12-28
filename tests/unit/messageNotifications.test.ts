import { expect, test } from 'vitest';
import {
  newMessageKeys,
  notificationText,
} from '../../src/app/messageNotifications';

test('only messages that newly became unread notify', () => {
  const before = new Set(['a\n迟到', 'b\n奶奶来接']);
  expect(newMessageKeys(before, new Set(['a\n迟到']))).toEqual([]);
  expect(
    newMessageKeys(before, new Set(['a\n迟到', 'b\n奶奶来接', 'c\n爸爸来接'])),
  ).toEqual(['c\n爸爸来接']);
  // A changed message counts as new.
  expect(newMessageKeys(before, new Set(['a\n晚十分钟']))).toEqual([
    'a\n晚十分钟',
  ]);
});

test('the notification text names neither the child nor the message', () => {
  expect(notificationText('pickup', 1)).toBe('有 1 条新的接领留言');
  expect(notificationText('attendance', 2)).toBe('有 2 条新的出勤留言');
});
