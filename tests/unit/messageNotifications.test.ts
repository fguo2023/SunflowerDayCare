import { expect, test } from 'vitest';
import {
  newMessageKeys,
  notificationText,
} from '../../src/app/messageNotifications';
import { validReply } from '../../src/features/pickup/privateMessages';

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

test('parents hear of replies and leave decisions without details', () => {
  expect(notificationText('reply', 1)).toBe('园方回复了您的留言');
  expect(notificationText('reply', 2)).toBe('园方回复了您的 2 条留言');
  expect(notificationText('leave', 1)).toBe('您的请假申请有回复了');
  expect(notificationText('leave', 3)).toBe('您的 3 条请假申请有回复了');
});

test('a staff reply is one line of at most twenty characters', () => {
  expect(validReply('收到，谢谢')).toBe(true);
  expect(validReply('好'.repeat(20))).toBe(true);
  expect(validReply('好'.repeat(21))).toBe(false);
  expect(validReply('   ')).toBe(false);
  expect(validReply('收到\n谢谢')).toBe(false);
});

test('a child marked ready notifies the parent without the name', () => {
  expect(notificationText('ready', 1)).toBe('孩子已准备好，可以来接了');
  expect(notificationText('ready', 2)).toBe('2 个孩子已准备好，可以来接了');
});
