import { renderToStaticMarkup } from 'react-dom/server';
import { Timestamp } from 'firebase/firestore';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';
import { RoleGuide } from '../../src/features/admin/AdminManual';
import { DropoffMessageInbox } from '../../src/features/attendance/DropoffMessageInbox';
import { LocaleProvider } from '../../src/app/locale';
import { PickupMessageField } from '../../src/features/pickup/PickupMessageField';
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
  expect(empty).toContain('接领留言仅本园老师和管理员可见。');
  expect(empty).toContain('其他家长和园内显示屏都看不到留言');
  // Folded under one short line.
  expect(empty).toContain('<summary>谁能看到这条留言？</summary>');
  expect(empty).not.toContain('<details class="message-hint" open');

  const sent = zh(<PickupMessageField saved={saved} onSave={save} />);
  expect(sent).toContain('data-folded="true"');
  expect(sent).toContain('接领留言已发送');
  // The sender reads back their own copy (owner, 2026-12-28).
  expect(sent).toContain('您的留言：');
  expect(sent).toContain(saved.message);
  expect(sent).toContain('修改留言');
  expect(sent).toContain('删除留言');
  expect(sent).not.toContain('<input');

  // A receipt without a copy shows only that it was sent.
  const bare = zh(
    <PickupMessageField saved={{ submittedAt: at }} onSave={save} />,
  );
  expect(bare).toContain('接领留言已发送');
  expect(bare).not.toContain('您的留言：');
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
  ).toContain('接领留言已发送');
  // Before check-in the card offers the drop-off panel instead.
  expect(
    parent({ status: undefined, inSchool: false, awaitingCheckIn: true }),
  ).not.toContain('接领留言');
  expect(parent({ status: 'completed', inSchool: false })).not.toContain(
    '接领留言',
  );
});

test('the parent guide highlights staff-only visibility for both messages', () => {
  const guide = zh(<RoleGuide role="parent" />);
  expect(guide).toContain('出勤留言和接领留言只有本园的老师和管理员可见');
  // Owner, 2026-12-28: iOS users swipe read notifications away.
  expect(guide).toContain(
    'iOS 用户注意：开启小铃铛后，收到通知看完请把通知划掉',
  );
  expect(guide).toContain('同一孩子的其他关联家长');
  expect(guide).toContain('园内显示屏不会显示或播报留言');
  expect(guide).toContain('Only teachers and administrators at this school');
});

test('unread pickup messages have their own heading and a read button', () => {
  const markup = zh(
    <DropoffMessageInbox
      names={new Map([['kid', 'Sample Kid']])}
      unread={[
        ['kid', { message: saved.message, relationship: saved.relationship }],
      ]}
      markSeen={() => {}}
      kind="pickup"
      onDelete={save}
    />,
  );
  expect(markup).toContain('待读接领留言 <strong>1</strong>');
  expect(markup).toContain('Sample Kid');
  expect(markup).toContain('妈妈');
  expect(markup).toContain(saved.message);
  expect(markup).toContain('>已读</button>');
  // Delete asks for a second tap before removing it for everyone.
  expect(markup).toContain('>删除</button>');
  expect(markup).not.toContain('确认删除');
  expect(markup).not.toContain('全部已读');
});

test('the parent can tick administrators only; the choice shows once sent', () => {
  const form = zh(<PickupMessageField saved={undefined} onSave={save} />);
  expect(form).toContain('type="checkbox"');
  expect(form).toContain('仅管理员可见');
  // The label alone, without a hint line (owner, 2026-12-28).
  expect(form).not.toContain('勾选后老师看不到');

  const sent = zh(
    <PickupMessageField
      saved={{ submittedAt: at, message: saved.message, adminOnly: true }}
      onSave={save}
    />,
  );
  expect(sent).toContain('接领留言已发送，仅本园管理员可见。');
  expect(sent).toContain('admin-only-tag');
});

test('administrators see the administrators-only tag on a message', () => {
  const markup = zh(
    <DropoffMessageInbox
      names={new Map([['kid', 'Sample Kid']])}
      unread={[
        [
          'kid',
          {
            message: saved.message,
            relationship: saved.relationship,
            adminOnly: true,
          },
        ],
      ]}
      markSeen={() => {}}
      kind="pickup"
    />,
  );
  expect(markup).toContain('admin-only-tag');
  expect(markup).toContain('仅管理员可见');
});

test('staff may reply once to a message; a reply shows instead of the button', () => {
  const message = {
    message: saved.message,
    relationship: saved.relationship,
    messageAt: at,
  };
  const open = zh(
    <DropoffMessageInbox
      names={new Map([['kid', 'Sample Kid']])}
      unread={[['kid', message]]}
      markSeen={() => {}}
      kind="pickup"
      replies={new Map()}
      onReply={save}
    />,
  );
  expect(open).toContain('>回复</button>');
  expect(open).toContain('回复Sample Kid的留言');

  const answered = zh(
    <DropoffMessageInbox
      names={new Map([['kid', 'Sample Kid']])}
      unread={[['kid', message]]}
      markSeen={() => {}}
      kind="pickup"
      replies={
        new Map([['kid', { reply: '收到', repliedAt: at, messageAt: at }]])
      }
      onReply={save}
    />,
  );
  expect(answered).toContain('已回复：');
  expect(answered).toContain('收到');
  expect(answered).not.toContain('>回复</button>');

  // A reply to an earlier message does not count.
  const changed = zh(
    <DropoffMessageInbox
      names={new Map([['kid', 'Sample Kid']])}
      unread={[['kid', { ...message, messageAt: at + 1 }]]}
      markSeen={() => {}}
      kind="pickup"
      replies={
        new Map([['kid', { reply: '收到', repliedAt: at, messageAt: at }]])
      }
      onReply={save}
    />,
  );
  expect(changed).not.toContain('已回复：');
  expect(changed).toContain('>回复</button>');
});

test('the sender sees the school reply under their own message', () => {
  const sent = zh(
    <PickupMessageField
      saved={{ submittedAt: at, message: saved.message, reply: '好的，收到' }}
      onSave={save}
    />,
  );
  expect(sent).toContain('园方回复：');
  expect(sent).toContain('好的，收到');
  expect(
    zh(
      <PickupMessageField
        saved={{ submittedAt: at, message: saved.message }}
        onSave={save}
      />,
    ),
  ).not.toContain('园方回复：');
});

test('the sender learns staff read the message, until a reply replaces it', () => {
  const read = zh(
    <PickupMessageField
      saved={{ submittedAt: at, message: saved.message, seen: true }}
      onSave={save}
    />,
  );
  expect(read).toContain('园方已读，暂未回复');
  const replied = zh(
    <PickupMessageField
      saved={{
        submittedAt: at,
        message: saved.message,
        seen: true,
        reply: '好的',
      }}
      onSave={save}
    />,
  );
  expect(replied).toContain('园方回复：');
  expect(replied).not.toContain('园方已读');
  expect(
    zh(
      <PickupMessageField
        saved={{ submittedAt: at, message: saved.message }}
        onSave={save}
      />,
    ),
  ).not.toContain('园方已读');
});

test('a long inbox shows three messages first, with Mark all read beside the heading', () => {
  const unread: [
    string,
    { message: string; relationship: typeof saved.relationship },
  ][] = ['a', 'b', 'c', 'd', 'e'].map((id) => [
    id,
    { message: `留言${id}`, relationship: saved.relationship },
  ]);
  const markup = zh(
    <DropoffMessageInbox
      names={new Map(unread.map(([id]) => [id, `Sample ${id}`]))}
      unread={unread}
      markSeen={() => {}}
    />,
  );
  expect(markup).toContain('待读出勤留言 <strong>5</strong>');
  expect(markup).toContain('留言c');
  expect(markup).not.toContain('留言d');
  expect(markup).toContain('显示其余 2 条');
  expect(markup.indexOf('全部已读')).toBeLessThan(markup.indexOf('留言a'));
});
