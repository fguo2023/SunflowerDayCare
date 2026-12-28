import { renderToStaticMarkup } from 'react-dom/server';
import { Timestamp } from 'firebase/firestore';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import {
  PickupMessageField,
  PickupMessageList,
} from '../../src/features/pickup/PickupMessageField';
import {
  familyChild,
  ParentView,
  type ParentPickupChild,
} from '../../src/features/pickup/PickupDemo';
import {
  parsePickupMessage,
  type PickupMessage,
} from '../../src/features/pickup/pickupMessages';

const at = Date.parse('2026-12-28T23:30:00Z');
const saved: PickupMessage = {
  message: '奶奶来接',
  submittedAt: at,
  relationship: { relationship: 'mother', relationshipNote: '' },
};
const save = async () => {};

function zh(node: ReactNode) {
  return renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">{node}</LocaleProvider>,
  );
}

test('a stored pickup message needs text and a server time', () => {
  expect(
    parsePickupMessage({
      message: '奶奶来接',
      submittedAt: Timestamp.fromMillis(at),
      relationship: 'mother',
      relationshipNote: '',
    }),
  ).toEqual(saved);
  expect(parsePickupMessage({ message: '奶奶来接' })).toBeNull();
  expect(
    parsePickupMessage({
      message: 'x'.repeat(21),
      submittedAt: Timestamp.fromMillis(at),
    }),
  ).toBeNull();
});

test('the parent sends one pickup message; once sent it folds with change and delete', () => {
  const empty = zh(<PickupMessageField saved={undefined} onSave={save} />);
  expect(empty).toContain('接领留言（选填，可不选时间）');
  expect(empty).toContain('0/20');
  expect(empty).toContain('发送留言');
  expect(empty).toContain('显示屏不显示');

  const sent = zh(<PickupMessageField saved={saved} onSave={save} />);
  expect(sent).toContain('data-folded="true"');
  expect(sent).toContain('已发送接领留言：');
  expect(sent).toContain('奶奶来接');
  expect(sent).toContain('修改留言');
  expect(sent).toContain('删除留言');
  expect(sent).not.toContain('<input');
});

function parent(pickup: Omit<ParentPickupChild, 'child' | 'pickupTime'>) {
  return zh(
    <ParentView
      familyChildren={[familyChild]}
      pickupChildren={[{ child: familyChild, pickupTime: null, ...pickup }]}
      pickupLocation={{ address: '' }}
      onSaveProfile={() => {}}
      onArrive={() => {}}
      onCancel={() => {}}
      onSavePickupTime={() => {}}
      onSendDropoff={save}
      onCancelDropoff={save}
      onSavePickupMessage={save}
    />,
  );
}

test('the pickup card offers the message once the child is in school, not before check-in or after pickup', () => {
  expect(parent({ status: undefined, inSchool: true })).toContain(
    '接领留言（选填，可不选时间）',
  );
  expect(
    parent({ status: undefined, inSchool: true, pickupMessage: saved }),
  ).toContain('已发送接领留言：');
  // Before check-in the card offers the drop-off panel instead.
  expect(
    parent({ status: undefined, inSchool: false, awaitingCheckIn: true }),
  ).not.toContain('接领留言');
  expect(parent({ status: 'completed', inSchool: false })).not.toContain(
    '接领留言',
  );
});

test('staff see each pickup message with the child and relationship', () => {
  const markup = zh(
    <PickupMessageList
      messages={new Map([['kid', saved]])}
      students={[{ id: 'kid', name: 'Sample Kid' }]}
    />,
  );
  expect(markup).toContain('接领留言 <strong>1</strong>');
  expect(markup).toContain('Sample Kid');
  expect(markup).toContain('妈妈');
  expect(markup).toContain('奶奶来接');
  expect(zh(<PickupMessageList messages={new Map()} students={[]} />)).toBe('');
});
