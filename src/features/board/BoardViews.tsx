import type { DocumentReference } from 'firebase/firestore';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import { SchoolTime } from '../pickup/SchoolTime';
import {
  deleteAnnouncement,
  maxAnnouncementLength,
  maxEvaluationLength,
  publishAnnouncement,
  saveEvaluation,
  updateAnnouncement,
  validAnnouncement,
  watchAnnouncements,
  watchChildEvaluations,
  type Announcement,
  type Evaluation,
} from './boardData';
import {
  announcementKey,
  evaluationKey,
  useBoardReadMarks,
} from './useBoardReadMarks';

const dayFormats = {
  en: new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  }),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  }),
};

function BoardDay({ day, today }: { day: string; today: string }) {
  const { locale, t } = useLocale();
  if (day === today) return <>{t('Today', '今天')}</>;
  return <>{dayFormats[locale].format(new Date(`${day}T00:00:00Z`))}</>;
}

/** The red count of unread board items. */
export function BoardUnread({ count }: { count: number }) {
  const { t } = useLocale();
  if (count === 0) return null;
  return (
    <span className="board-unread" role="status" aria-atomic="true">
      {t(`${count} unread`, `${count} 条未读`)}
    </span>
  );
}

function NewTag() {
  const { t } = useLocale();
  return <span className="board-new">{t('New', '新')}</span>;
}

/** Read-only announcements, newest first. */
export function AnnouncementItems({
  announcements,
  today,
  isNew = () => false,
  actions,
}: {
  announcements: readonly Announcement[];
  today: string;
  isNew?: (announcement: Announcement) => boolean;
  actions?: (announcement: Announcement) => ReactNode;
}) {
  const { t } = useLocale();
  if (announcements.length === 0)
    return (
      <p className="board-empty">
        {t('No announcements in the last 5 days.', '最近 5 天没有公告。')}
      </p>
    );
  return (
    <ul className="board-list">
      {announcements.map((announcement) => (
        <li key={announcement.id} className="board-item">
          <p className="board-meta">
            <BoardDay day={announcement.day} today={today} />{' '}
            <SchoolTime at={announcement.createdAt} />
            {announcement.updatedAt !== announcement.createdAt &&
              t(' · Edited', ' · 已修改')}
            {isNew(announcement) && <NewTag />}
          </p>
          <p className="board-text">{announcement.text}</p>
          {actions?.(announcement)}
        </li>
      ))}
    </ul>
  );
}

function TextCount({ value, limit }: { value: string; limit: number }) {
  return (
    <span className="board-count" aria-hidden="true">
      {value.length}/{limit}
    </span>
  );
}

/** Teachers: today's announcements to read, with the unread count. */
export function TeacherAnnouncements({
  announcements,
  failed,
  today,
  marks,
}: {
  announcements: readonly Announcement[] | undefined;
  failed: boolean;
  today: string;
  marks: ReturnType<typeof useBoardReadMarks>;
}) {
  const { t } = useLocale();
  const headingId = useId();
  // What was new when the page opened keeps its tag while it is open.
  const [shownNew, setShownNew] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!announcements) return;
    const unread = announcements.map(announcementKey).filter(marks.unread);
    if (unread.length === 0) return;
    setShownNew((current) => new Set([...current, ...unread]));
    marks.markRead(unread);
  });
  return (
    <section className="panel board-panel" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('Announcements', '园所公告')}</h2>
      {failed ? (
        <p role="alert">
          {t(
            'Announcements are unavailable. Refresh to try again.',
            '无法读取公告，请刷新重试。',
          )}
        </p>
      ) : !announcements ? (
        <p role="status">{t('Loading…', '正在读取…')}</p>
      ) : (
        <AnnouncementItems
          announcements={announcements}
          today={today}
          isNew={(announcement) => shownNew.has(announcementKey(announcement))}
        />
      )}
    </section>
  );
}

/**
 * The administrator posts, changes and deletes announcements of up to 600
 * characters; every parent and teacher sees them for five days.
 */
export function AnnouncementManager({
  school,
  today,
  actorUid,
  announcements,
  failed,
}: {
  school: DocumentReference;
  today: string;
  actorUid: string;
  announcements: readonly Announcement[] | undefined;
  failed: boolean;
}) {
  const { t } = useLocale();
  const headingId = useId();
  const fieldId = useId();
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string }>();
  const [confirmingDelete, setConfirmingDelete] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<
    'sent' | 'saved' | 'deleted' | 'failed'
  >();

  async function run(action: () => Promise<unknown>, done: typeof status) {
    if (busy) return;
    setBusy(true);
    setStatus(undefined);
    try {
      await action();
      setStatus(done);
      return true;
    } catch {
      setStatus('failed');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="panel board-panel board-manager"
      aria-labelledby={headingId}
    >
      <h2 id={headingId}>{t('Announcements', '园所公告')}</h2>
      <form
        className="board-form"
        onSubmit={(event) => {
          event.preventDefault();
          const text = draft.trim();
          if (!validAnnouncement(text)) return;
          void run(
            () => publishAnnouncement(school, today, actorUid, text),
            'sent',
          ).then((sent) => sent && setDraft(''));
        }}
      >
        <label htmlFor={fieldId} className="board-label">
          {t('New announcement for all parents', '新公告（发给所有家长）')}
          <TextCount value={draft} limit={maxAnnouncementLength} />
        </label>
        <textarea
          id={fieldId}
          rows={4}
          maxLength={maxAnnouncementLength}
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t(
            'For example: Tomorrow is pajama day.',
            '例如：明天是睡衣日，请给孩子穿睡衣来园。',
          )}
        />
        <p className="board-hint">
          {t(
            'Teachers and every linked parent can read it for 5 days. No notification is sent.',
            '老师和所有已关联家长都能看到，保留 5 天，不发送通知。',
          )}
        </p>
        <div className="board-actions">
          <button
            className="primary-button"
            type="submit"
            disabled={busy || !validAnnouncement(draft.trim())}
          >
            {busy && !editing ? t('Posting…', '发布中…') : t('Post', '发布')}
          </button>
        </div>
      </form>
      {status && (
        <p
          className="pickup-status"
          role={status === 'failed' ? 'alert' : 'status'}
        >
          {status === 'sent'
            ? t('Announcement posted.', '公告已发布。')
            : status === 'saved'
              ? t('Announcement changed.', '公告已修改。')
              : status === 'deleted'
                ? t('Announcement deleted.', '公告已删除。')
                : t(
                    'Not saved. Check the connection and try again.',
                    '未保存，请检查网络后重试。',
                  )}
        </p>
      )}
      <h3>{t('Last 5 days', '最近 5 天')}</h3>
      {failed ? (
        <p role="alert">
          {t(
            'Announcements are unavailable. Refresh to try again.',
            '无法读取公告，请刷新重试。',
          )}
        </p>
      ) : !announcements ? (
        <p role="status">{t('Loading…', '正在读取…')}</p>
      ) : (
        <AnnouncementItems
          announcements={announcements}
          today={today}
          actions={(announcement) =>
            editing?.id === announcement.id ? (
              <form
                className="board-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const text = editing.text.trim();
                  if (!validAnnouncement(text)) return;
                  void run(
                    () =>
                      updateAnnouncement(
                        school,
                        announcement.id,
                        actorUid,
                        text,
                      ),
                    'saved',
                  ).then((saved) => saved && setEditing(undefined));
                }}
              >
                <label className="board-label">
                  {t('Change announcement', '修改公告')}
                  <TextCount
                    value={editing.text}
                    limit={maxAnnouncementLength}
                  />
                  <textarea
                    rows={4}
                    maxLength={maxAnnouncementLength}
                    value={editing.text}
                    disabled={busy}
                    onChange={(event) =>
                      setEditing({
                        id: announcement.id,
                        text: event.target.value,
                      })
                    }
                  />
                </label>
                <div className="board-actions">
                  <button
                    className="secondary-button"
                    type="submit"
                    disabled={busy || !validAnnouncement(editing.text.trim())}
                  >
                    {t('Save', '保存')}
                  </button>
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={busy}
                    onClick={() => setEditing(undefined)}
                  >
                    {t('Cancel', '取消')}
                  </button>
                </div>
              </form>
            ) : (
              <div className="board-actions">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setConfirmingDelete(undefined);
                    setStatus(undefined);
                    setEditing({
                      id: announcement.id,
                      text: announcement.text,
                    });
                  }}
                >
                  {t('Change', '修改')}
                </button>
                {confirmingDelete === announcement.id ? (
                  <>
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => deleteAnnouncement(school, announcement.id),
                          'deleted',
                        ).then(() => setConfirmingDelete(undefined))
                      }
                    >
                      {t('Confirm delete', '确认删除')}
                    </button>
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmingDelete(undefined)}
                    >
                      {t('Cancel', '取消')}
                    </button>
                  </>
                ) : (
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setEditing(undefined);
                      setConfirmingDelete(announcement.id);
                    }}
                  >
                    {t('Delete', '删除')}
                  </button>
                )}
              </div>
            )
          }
        />
      )}
    </section>
  );
}

/**
 * Teachers and administrators: an optional report of up to 200 characters
 * for each child checked in today; the child's guardians read it.
 */
export function EvaluationPanel({
  school,
  today,
  actorUid,
  students,
  evaluations,
  failed,
}: {
  school: DocumentReference;
  today: string;
  actorUid: string;
  students: readonly { id: string; name: string }[];
  evaluations: ReadonlyMap<string, Evaluation> | undefined;
  failed: boolean;
}) {
  const { t } = useLocale();
  const headingId = useId();
  const [editing, setEditing] = useState<{ id: string; text: string }>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{
    id: string;
    result: 'saved' | 'deleted' | 'failed';
  }>();
  const written = evaluations
    ? students.filter(({ id }) => evaluations.has(id)).length
    : 0;

  async function save(id: string, text: string) {
    if (busy) return;
    setBusy(true);
    setStatus(undefined);
    try {
      await saveEvaluation(school, today, id, actorUid, text);
      setStatus({ id, result: text.trim() ? 'saved' : 'deleted' });
      setEditing(undefined);
    } catch {
      setStatus({ id, result: 'failed' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="panel board-panel evaluation-panel"
      aria-labelledby={headingId}
    >
      <h2 id={headingId}>{t('Today’s reports', '今日表现')}</h2>
      <p className="board-hint">
        {t(
          'Optional. Up to 200 characters for each child checked in today. Only that child’s linked parents can read it, for 5 days.',
          '可选填。每位今天已签到的孩子最多写 200 字，只有该孩子的关联家长能看到，保留 5 天。',
        )}
      </p>
      {failed ? (
        <p role="alert">
          {t(
            'Reports are unavailable. Refresh to try again.',
            '无法读取今日表现，请刷新重试。',
          )}
        </p>
      ) : !evaluations ? (
        <p role="status">{t('Loading…', '正在读取…')}</p>
      ) : students.length === 0 ? (
        <p className="board-empty">
          {t('No child is checked in yet today.', '今天还没有已签到的孩子。')}
        </p>
      ) : (
        <>
          <p className="board-progress">
            {t(
              `${written} of ${students.length} written`,
              `已写 ${written} / ${students.length} 位`,
            )}
          </p>
          <ul className="board-list evaluation-list">
            {students.map(({ id, name }) => {
              const evaluation = evaluations.get(id);
              const open = editing?.id === id;
              const result = status?.id === id ? status.result : undefined;
              return (
                <li key={id} className="board-item evaluation-item">
                  <p className="evaluation-name">
                    <strong>{name}</strong>
                    {!evaluation && !open && (
                      <span className="evaluation-none">
                        {t('Not written', '未评价')}
                      </span>
                    )}
                  </p>
                  {open ? (
                    <form
                      className="board-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void save(id, editing.text);
                      }}
                    >
                      <label className="board-label">
                        {t(`Report for ${name}`, `${name}的今日表现`)}
                        <TextCount
                          value={editing.text}
                          limit={maxEvaluationLength}
                        />
                        <textarea
                          rows={3}
                          maxLength={maxEvaluationLength}
                          value={editing.text}
                          disabled={busy}
                          onChange={(event) =>
                            setEditing({ id, text: event.target.value })
                          }
                        />
                      </label>
                      <div className="board-actions">
                        <button
                          className="secondary-button"
                          type="submit"
                          disabled={
                            busy ||
                            !editing.text.trim() ||
                            editing.text.trim() === evaluation?.text
                          }
                        >
                          {busy ? t('Saving…', '保存中…') : t('Save', '保存')}
                        </button>
                        <button
                          className="secondary-button"
                          type="button"
                          disabled={busy}
                          onClick={() => setEditing(undefined)}
                        >
                          {t('Cancel', '取消')}
                        </button>
                        {evaluation && (
                          <button
                            className="secondary-button"
                            type="button"
                            disabled={busy}
                            onClick={() => void save(id, '')}
                          >
                            {t('Delete', '删除')}
                          </button>
                        )}
                      </div>
                    </form>
                  ) : (
                    <>
                      {evaluation && (
                        <p className="board-text">{evaluation.text}</p>
                      )}
                      <div className="board-actions">
                        <button
                          className="secondary-button"
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setStatus(undefined);
                            setEditing({ id, text: evaluation?.text ?? '' });
                          }}
                        >
                          {evaluation
                            ? t('Change', '修改')
                            : t('Write', '写评价')}
                        </button>
                      </div>
                    </>
                  )}
                  {result && (
                    <p
                      className="pickup-status"
                      role={result === 'failed' ? 'alert' : 'status'}
                    >
                      {result === 'saved'
                        ? t(
                            'Saved. The parents can read it.',
                            '已保存，家长可以看到。',
                          )
                        : result === 'deleted'
                          ? t('Deleted.', '已删除。')
                          : t(
                              'Not saved. Check the connection and try again.',
                              '未保存，请检查网络后重试。',
                            )}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

/** One collapsible parent section with its unread count. */
function ParentBoardSection({
  title,
  unreadCount,
  onOpen,
  children,
}: {
  title: string;
  unreadCount: number;
  onOpen: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <section
      className="panel family-panel parent-board"
      aria-labelledby={`${id}-heading`}
    >
      <h2 id={`${id}-heading`}>
        <button
          className="leave-review-toggle parent-leave-toggle"
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={() => {
            if (!open) onOpen();
            setOpen(!open);
          }}
        >
          <span>{title}</span>
          <BoardUnread count={unreadCount} />
          <span aria-hidden="true" className="leave-review-chevron" />
        </button>
      </h2>
      <div id={`${id}-body`} className="parent-board-body" hidden={!open}>
        {open && children}
      </div>
    </section>
  );
}

/**
 * Parents (owner, 2026-12-28): the announcement board and the daily
 * reports for their children, each kept five days, with a red count of
 * unread items. No notification is sent; read marks stay on this device.
 */
export function ParentBoard({
  school,
  uid,
  today,
  familyChildren,
}: {
  school: DocumentReference;
  uid: string;
  today: string;
  familyChildren: readonly { id: string; name: string }[];
}) {
  const { t } = useLocale();
  const [announcements, setAnnouncements] = useState<Announcement[]>();
  const [announcementsFailed, setAnnouncementsFailed] = useState(false);
  const [evaluations, setEvaluations] = useState<Evaluation[]>();
  const [evaluationsFailed, setEvaluationsFailed] = useState(false);
  const [shownNew, setShownNew] = useState<ReadonlySet<string>>(new Set());
  const childKey = familyChildren
    .map(({ id }) => id)
    .sort()
    .join('/');

  useEffect(() => {
    setAnnouncementsFailed(false);
    return watchAnnouncements(school, today, setAnnouncements, () =>
      setAnnouncementsFailed(true),
    );
  }, [school.path, today]);

  useEffect(() => {
    setEvaluations(undefined);
    setEvaluationsFailed(false);
    return watchChildEvaluations(
      school,
      today,
      childKey ? childKey.split('/') : [],
      setEvaluations,
      () => setEvaluationsFailed(true),
    );
  }, [school.path, today, childKey]);

  const announcementMarks = useBoardReadMarks(
    `${school.path}/announcements`,
    uid,
    announcements?.map(announcementKey),
  );
  const evaluationMarks = useBoardReadMarks(
    `${school.path}/evaluations`,
    uid,
    evaluations?.map(evaluationKey),
  );
  const names = new Map(familyChildren.map(({ id, name }) => [id, name]));

  function open(marks: typeof announcementMarks, keys: string[] | undefined) {
    if (!keys) return;
    const unread = keys.filter(marks.unread);
    setShownNew((current) => new Set([...current, ...unread]));
    marks.markRead(unread);
  }

  return (
    <>
      <ParentBoardSection
        title={t('Announcements', '园所公告')}
        unreadCount={announcementMarks.unreadCount}
        onOpen={() =>
          open(announcementMarks, announcements?.map(announcementKey))
        }
      >
        {announcementsFailed ? (
          <p role="alert">
            {t(
              'Announcements are unavailable. Refresh to try again.',
              '无法读取公告，请刷新重试。',
            )}
          </p>
        ) : !announcements ? (
          <p role="status">{t('Loading…', '正在读取…')}</p>
        ) : (
          <AnnouncementItems
            announcements={announcements}
            today={today}
            isNew={(announcement) =>
              shownNew.has(announcementKey(announcement)) ||
              announcementMarks.unread(announcementKey(announcement))
            }
          />
        )}
      </ParentBoardSection>
      <ParentBoardSection
        title={t('Daily reports', '今日表现')}
        unreadCount={evaluationMarks.unreadCount}
        onOpen={() => open(evaluationMarks, evaluations?.map(evaluationKey))}
      >
        {evaluationsFailed ? (
          <p role="alert">
            {t(
              'Reports are unavailable. Refresh to try again.',
              '无法读取今日表现，请刷新重试。',
            )}
          </p>
        ) : !evaluations ? (
          <p role="status">{t('Loading…', '正在读取…')}</p>
        ) : evaluations.length === 0 ? (
          <p className="board-empty">
            {t(
              'No report from the teachers in the last 5 days.',
              '最近 5 天老师还没有写今日表现。',
            )}
          </p>
        ) : (
          <ul className="board-list">
            {evaluations.map((evaluation) => {
              const key = evaluationKey(evaluation);
              return (
                <li key={key} className="board-item">
                  <p className="board-meta">
                    <strong>{names.get(evaluation.studentId)}</strong>
                    {' · '}
                    <BoardDay day={evaluation.day} today={today} />
                    {(shownNew.has(key) || evaluationMarks.unread(key)) && (
                      <NewTag />
                    )}
                  </p>
                  <p className="board-text">{evaluation.text}</p>
                </li>
              );
            })}
          </ul>
        )}
      </ParentBoardSection>
    </>
  );
}

/** The administrator's announcement page, with its own listener. */
export function AdminAnnouncements({
  school,
  today,
  actorUid,
}: {
  school: DocumentReference;
  today: string;
  actorUid: string;
}) {
  const [announcements, setAnnouncements] = useState<Announcement[]>();
  const [failed, setFailed] = useState(false);
  useEffect(
    () =>
      watchAnnouncements(
        school,
        today,
        (next) => {
          setAnnouncements(next);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [school.path, today],
  );
  return (
    <AnnouncementManager
      school={school}
      today={today}
      actorUid={actorUid}
      announcements={announcements}
      failed={failed}
    />
  );
}
