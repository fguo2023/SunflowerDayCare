import type { DocumentReference } from 'firebase/firestore';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import {
  StaffNoteFilters,
  matchesName,
  noteStudentName,
  type NameSelection,
} from './AdminNoteFilters';
import { boardCutoff, type BoardWindow } from './boardRetention';
import {
  ParentLeaveRequests,
  useParentLeaveRequests,
} from '../pickup/ParentLeaveRequests';
import type { SchoolStudent } from '../attendance/useStudentRoster';
import { FamilyHelp } from '../pickup/FamilyHelp';
import { SchoolTime } from '../pickup/SchoolTime';
import {
  AlreadyEvaluatedError,
  deleteAnnouncement,
  deleteEvaluation,
  maxAnnouncementLength,
  maxEvaluationLength,
  maxNotesPerDay,
  notesOf,
  publishAnnouncement,
  recentBoardDays,
  watchStaffEvaluations,
  saveEvaluation,
  updateAnnouncement,
  validAnnouncement,
  validEvaluation,
  watchAnnouncements,
  watchChildEvaluations,
  type Announcement,
  type Evaluation,
} from './boardData';
import {
  announcementKey,
  evaluationKey,
  useBoardReadMarks,
  type BoardReadMarks,
} from './useBoardReadMarks';
import { FunTitle } from '../../app/FunTitle';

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
    <span
      className="board-unread"
      data-count={count}
      role="status"
      aria-atomic="true"
    >
      {t(`${count} unread`, `${count} 条未读`)}
    </span>
  );
}

function NewTag() {
  const { t } = useLocale();
  return <span className="board-new">{t('New', '新')}</span>;
}

function TextCount({ value, limit }: { value: string; limit: number }) {
  return (
    <span className="board-count" aria-hidden="true">
      {value.length}/{limit}
    </span>
  );
}

/** “Administrator” or the teacher’s name, as the parents see it. */
export function EvaluationAuthor({ evaluation }: { evaluation: Evaluation }) {
  const { t } = useLocale();
  return <>{authorLabel(evaluation, t)}</>;
}

function authorLabel(
  evaluation: Evaluation,
  t: ReturnType<typeof useLocale>['t'],
) {
  const name = evaluation.authorName.trim();
  if (evaluation.authorRole === 'ADMIN') return t('Administrator', '管理员');
  if (!name) return t('Teacher', '老师');
  return t(`Teacher ${name}`, `${name}老师`);
}

/**
 * A note's title follows the wording pack (owner, 2026-12-28): v1 and v2
 * “秀秀园丁 → 来来向日葵的悄悄话” (owner, 2026-12-29), v3 “秀秀园丁 → 来来”,
 * plain wording and
 * English “child · author”.
 */
export function NoteTitle({
  evaluation,
  child,
  fun,
  own = false,
}: {
  evaluation: Evaluation;
  child: ReactNode;
  fun: boolean;
  own?: boolean;
}) {
  const { t, fun: sunflower, wording } = useLocale();
  if (!fun || !sunflower)
    return (
      <>
        <strong>{child}</strong> ·{' '}
        {own ? t('You', '我') : authorLabel(evaluation, t)}
      </>
    );
  const name = evaluation.authorName.trim();
  const gardener =
    evaluation.authorRole === 'ADMIN'
      ? '管理员'
      : name
        ? `${name}园丁`
        : '园丁';
  const author = <strong>{own ? `${gardener}（我）` : gardener}</strong>;
  if (wording === 'v3')
    return (
      <>
        {author} → <strong>{child}</strong>
      </>
    );
  return (
    <>
      {author} → <strong>{child}</strong>向日葵的悄悄话
    </>
  );
}

/**
 * One folded board item (owner, 2026-12-28): the summary shows when and the
 * first line; tapping it opens the whole text. Opening it marks it read.
 */
function BoardEntry({
  meta,
  text,
  isNew = false,
  onOpen,
  onFold,
  children,
}: {
  meta: ReactNode;
  text: string;
  isNew?: boolean;
  onOpen?: () => void;
  onFold?: () => void;
  children?: ReactNode;
}) {
  return (
    <li className="board-item">
      <details
        className="board-entry"
        onToggle={(event) => {
          if (event.currentTarget.open) onOpen?.();
          else onFold?.();
        }}
      >
        <summary>
          <span className="board-meta">
            <span>{meta}</span>
            {isNew && <NewTag />}
          </span>
          <span className="board-preview">{text.split('\n')[0]}</span>
        </summary>
        <div className="board-entry-body">
          <p className="board-text">{text}</p>
          {children}
        </div>
      </details>
    </li>
  );
}

function BoardDateFilter({
  today,
  category,
  value,
  onChange,
  unread,
  disabled,
}: {
  today: string;
  category: BoardWindow;
  value: string;
  onChange: (day: string) => void;
  unread?: number;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const forAnnouncements = category !== 'evaluations';
  return (
    <label className="board-date">
      {forAnnouncements
        ? t('Announcement date', '公告日期')
        : t('Date', '日期')}
      <select
        data-history={value !== 'today'}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="today">{t('Today', '今天')}</option>
        <option value="past">
          {forAnnouncements
            ? t('All past announcements', '全部往日公告')
            : t('All past days', '全部历史日期')}
          {unread ? t(` (${unread} unread)`, `（${unread} 条未读）`) : ''}
        </option>
        {recentBoardDays(today, category)
          .slice(1)
          .map((day) => (
            <option key={day} value={day}>
              {day}
            </option>
          ))}
      </select>
    </label>
  );
}

/** Show past unread counts before opening the date menu. History stays opt-in. */
function BoardResults({
  count,
  day,
  onDay,
  announcements = false,
  noun = '留言',
  unread = 0,
  disabled = false,
  onReset,
}: {
  count: number;
  day: string;
  onDay: (day: string) => void;
  announcements?: boolean;
  /** What notes are called: 传信 for teachers and families, 悄悄话 for the
   * administrator (owner, 2026-12-28). */
  noun?: string;
  unread?: number;
  disabled?: boolean;
  onReset?: () => void;
}) {
  const { t } = useLocale();
  const today = day === 'today';
  const history = announcements
    ? t('Past announcements', '往日公告')
    : t('Past notes', `往日${noun}`);
  const total = announcements
    ? t(
        count === 1 ? '1 announcement' : `${count} announcements`,
        `共 ${count} 条公告`,
      )
    : t(count === 1 ? '1 note' : `${count} notes`, `共 ${count} 条${noun}`);
  return (
    <div className="note-results">
      <span role="status">{total}</span>
      {today && (
        <button type="button" disabled={disabled} onClick={() => onDay('past')}>
          {history}
          {unread > 0 && <BoardUnread count={unread} />}
        </button>
      )}
      {onReset ? (
        <button type="button" disabled={disabled} onClick={onReset}>
          {t('Reset filters', '重置筛选')}
        </button>
      ) : (
        !today && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onDay('today')}
          >
            {t('Back to today', '回到今天')}
          </button>
        )
      )}
    </div>
  );
}

/** The same opt-in history view for administrators, teachers and families. */
export function AnnouncementItems({
  announcements,
  today,
  category = 'announcements',
  isNew = () => false,
  onOpen,
  actions,
  onDateChange,
  onFold,
  busy,
}: {
  announcements: readonly Announcement[];
  today: string;
  category?: Exclude<BoardWindow, 'evaluations'>;
  isNew?: (announcement: Announcement) => boolean;
  onOpen?: (announcement: Announcement) => void;
  busy?: boolean;
  onDateChange?: () => void;
  onFold?: (id: string) => void;
  actions?: (announcement: Announcement) => ReactNode;
}) {
  const { t } = useLocale();
  const [day, setDay] = useState('today');
  const cutoff = boardCutoff(today, category);
  const earlier = announcements.filter(
    (item) => item.day >= cutoff && item.day < today,
  );
  const unread = earlier.filter(isNew).length;
  function chooseDay(next: string) {
    setDay(next);
    onDateChange?.();
  }
  const shown =
    day === 'today'
      ? announcements.filter((item) => item.day === today)
      : day === 'past'
        ? earlier
        : earlier.filter((item) => item.day === day);
  return (
    <>
      <div className="board-filters announcement-filters">
        <BoardDateFilter
          category={category}
          today={today}
          value={day}
          disabled={busy}
          onChange={chooseDay}
          unread={unread}
        />
      </div>
      <BoardResults
        announcements
        count={shown.length}
        day={day}
        unread={unread}
        disabled={busy}
        onDay={chooseDay}
      />
      {shown.length === 0 ? (
        <p role="status" className="board-empty">
          {day === 'today'
            ? t('No announcements today.', '今天暂无公告。')
            : day === 'past'
              ? t('No past announcements.', '暂无往日公告。')
              : t('No announcements on this date.', '所选日期没有公告。')}
        </p>
      ) : (
        <ul className="board-list" key={day}>
          {shown.map((announcement) => (
            <BoardEntry
              key={announcement.id}
              text={announcement.text}
              isNew={isNew(announcement)}
              onOpen={() => onOpen?.(announcement)}
              onFold={() => onFold?.(announcement.id)}
              meta={
                <>
                  <BoardDay day={announcement.day} today={today} />{' '}
                  <SchoolTime at={announcement.createdAt} />
                  {announcement.updatedAt !== announcement.createdAt &&
                    t(' · Edited', ' · 已修改')}
                </>
              }
            >
              {actions?.(announcement)}
            </BoardEntry>
          ))}
        </ul>
      )}
    </>
  );
}

/** Teachers: announcements to read, each folded until opened. */
export function TeacherAnnouncements({
  announcements,
  failed,
  today,
  marks,
}: {
  announcements: readonly Announcement[] | undefined;
  failed: boolean;
  today: string;
  marks: BoardReadMarks;
}) {
  const { t, w } = useLocale();
  const headingId = useId();
  return (
    <section className="panel board-panel" aria-labelledby={headingId}>
      <h2 id={headingId}>
        <FunTitle emoji="📢">{w('announcements')}</FunTitle>
      </h2>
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
          key={today}
          announcements={announcements}
          category="readerAnnouncements"
          today={today}
          isNew={(announcement) => marks.unread(announcementKey(announcement))}
          onOpen={(announcement) =>
            marks.markRead([announcementKey(announcement)])
          }
        />
      )}
    </section>
  );
}

function SaveFailed() {
  const { t } = useLocale();
  return (
    <>
      {t(
        'Not saved. Check the connection and try again.',
        '未保存，请检查网络后重试。',
      )}
    </>
  );
}

/**
 * The administrator posts, changes and deletes announcements of up to 600
 * characters; parents and teachers see seven dates, administrators fourteen.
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
  const { t, w } = useLocale();
  const headingId = useId();
  const fieldId = useId();
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string }>();
  const [confirmingDelete, setConfirmingDelete] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<
    'sent' | 'saved' | 'deleted' | 'failed'
  >();

  async function run(action: () => Promise<unknown>, done: typeof status) {
    if (busy) return false;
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
      <header className="announcement-heading">
        <h2 id={headingId}>{w('announcements')}</h2>
        {!composing && (
          <button
            className="primary-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setStatus(undefined);
              setEditing(undefined);
              setConfirmingDelete(undefined);
              setComposing(true);
            }}
          >
            {w('addAnnouncement')}
          </button>
        )}
      </header>
      {composing && (
        <form
          className="board-form"
          onSubmit={(event) => {
            event.preventDefault();
            const text = draft.trim();
            if (!validAnnouncement(text)) return;
            void run(
              () => publishAnnouncement(school, today, actorUid, text),
              'sent',
            ).then((sent) => {
              if (sent) {
                setDraft('');
                setComposing(false);
              }
            });
          }}
        >
          <label htmlFor={fieldId} className="board-label">
            {t('New announcement for all parents', '新公告（发给所有家长）')}
            <TextCount value={draft} limit={maxAnnouncementLength} />
          </label>
          <textarea
            autoFocus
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
              'Parents and teachers can read it for 7 days and administrators for 14 days, including today. No notification is sent.',
              '已关联家长和老师可查看 7 天，管理员可查看 14 天，含今天。发布后不发送通知。',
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
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => {
                setDraft('');
                setComposing(false);
                setStatus(undefined);
              }}
            >
              {t('Cancel', '取消')}
            </button>
          </div>
        </form>
      )}
      {status && (
        <p
          className="pickup-status"
          role={status === 'failed' ? 'alert' : 'status'}
        >
          {status === 'sent' ? (
            t('Announcement posted.', '公告已发布。')
          ) : status === 'saved' ? (
            t('Announcement changed.', '公告已修改。')
          ) : status === 'deleted' ? (
            t('Announcement deleted.', '公告已删除。')
          ) : (
            <SaveFailed />
          )}
        </p>
      )}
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
          key={composing ? 'new' : today}
          announcements={announcements}
          today={today}
          busy={busy}
          onFold={(id) =>
            setConfirmingDelete((prev) => (prev === id ? undefined : prev))
          }
          onDateChange={() => {
            setStatus(undefined);
            setEditing(undefined);
            setConfirmingDelete(undefined);
          }}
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
                  disabled={busy || confirmingDelete === announcement.id}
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
                      className="secondary-button board-delete-confirm"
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
                    className="secondary-button board-delete"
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

type EvaluationAccess = {
  school: DocumentReference;
  actorUid: string;
  today: string;
  isAdmin: boolean;
};

export function EvaluationForm({
  school,
  actorUid,
  today,
  student,
  original,
  onClose,
  onSaved,
}: EvaluationAccess & {
  student: { id: string; name: string };
  original?: Evaluation;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, w } = useLocale();
  const [text, setText] = useState(original?.text ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'taken' | 'failed'>();
  return (
    <form
      className="board-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !validEvaluation(text.trim())) return;
        setBusy(true);
        setError(undefined);
        try {
          await saveEvaluation(
            school,
            original?.day ?? today,
            student.id,
            actorUid,
            text,
            original,
          );
          onSaved();
        } catch (error) {
          setError(error instanceof AlreadyEvaluatedError ? 'taken' : 'failed');
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="board-label">
        {w('noteFor', student.name)}
        <TextCount value={text} limit={maxEvaluationLength} />
        <textarea
          rows={3}
          autoFocus
          maxLength={maxEvaluationLength}
          required
          value={text}
          disabled={busy}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      {error && (
        <p role="alert">
          {error === 'taken' ? (
            t(
              'This child already has two notes today.',
              `这个孩子今天已有 2 条${w('notes')}，不能再写。`,
            )
          ) : (
            <SaveFailed />
          )}
        </p>
      )}
      <div className="board-actions">
        <button
          type="submit"
          className="primary-button"
          disabled={
            busy ||
            !validEvaluation(text.trim()) ||
            original?.text === text.trim()
          }
        >
          {busy ? t('Saving…', '保存中…') : t('Save', '保存')}
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={busy}
          onClick={onClose}
        >
          {t('Cancel', '取消')}
        </button>
      </div>
    </form>
  );
}

/** On the attendance list: write a note while the child has fewer than two
 * today; the panel lists, changes and deletes them. */
export function RosterEvaluation({
  student,
  notes,
  ...access
}: EvaluationAccess & {
  student: { id: string; name: string };
  notes: readonly Evaluation[];
}) {
  const { t, w } = useLocale();
  const [open, setOpen] = useState(false);
  const full = notes.length >= maxNotesPerDay;
  // Teachers write 园丁传信, the administrator 园丁悄悄话 (owner, 2026-12-28).
  // The words follow the wording pack (owner, 2026-12-28).
  const word = w('noteWord');
  const longWord = w('notes');
  const form =
    open && !full ? (
      <EvaluationForm
        {...access}
        student={student}
        onClose={() => setOpen(false)}
        onSaved={() => setOpen(false)}
      />
    ) : null;
  const action = (
    <button
      type="button"
      className="secondary-button roster-note-button"
      disabled={full || open}
      aria-expanded={open && !full}
      aria-label={
        full
          ? t(
              `Note limit reached for ${student.name}, ${maxNotesPerDay} notes today`,
              `${student.name}今天${word}已满，已写 ${maxNotesPerDay} 条`,
            )
          : t(
              `Add a note for ${student.name}, ${notes.length} of ${maxNotesPerDay} written today`,
              `给${student.name}写${longWord}，今天已写 ${notes.length} 条，最多 ${maxNotesPerDay} 条`,
            )
      }
      onClick={() => setOpen(true)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 5h16v11H10l-5 4v-4H4z" />
      </svg>
      <span>{t('Note', `写${word}`)}</span>
      {full ? (
        <span className="roster-note-count">
          {t('Limit reached', `${word}已满`)}
        </span>
      ) : (
        notes.length > 0 && (
          <span className="roster-note-count">
            {notes.length}/{maxNotesPerDay}
          </span>
        )
      )}
    </button>
  );
  // The same disabled "Limit reached" button for teachers and
  // administrators, so the row keeps its shape (owner, 2026-12-28).
  return (
    <div className="roster-evaluation">
      {action}
      {form}
    </div>
  );
}

type NoteFilter = NameSelection & { day: string };
const defaultFilter: NoteFilter = { day: 'today', studentId: '' };

export function filterEvaluations(
  items: readonly Evaluation[],
  today: string,
  filter: NoteFilter,
) {
  const cutoff = boardCutoff(today, 'evaluations');
  return items.filter(
    (item) =>
      item.day >= cutoff &&
      (filter.day === 'today'
        ? item.day === today
        : item.day < today &&
          (filter.day === 'past' || item.day === filter.day)) &&
      (!filter.studentId || item.studentId === filter.studentId) &&
      (!filter.authorUid || item.authorUid === filter.authorUid),
  );
}

/** The authors of the given notes, for the administrator's filter. */
export function noteAuthors(items: Iterable<Evaluation>) {
  const found = new Map<string, Evaluation>();
  for (const item of items)
    if (!found.has(item.authorUid)) found.set(item.authorUid, item);
  return [...found.values()].sort(
    (a, b) =>
      (a.authorRole === 'ADMIN' ? 0 : 1) - (b.authorRole === 'ADMIN' ? 0 : 1) ||
      a.authorName.localeCompare(b.authorName, 'zh-CN'),
  );
}

export function NoteFilters({
  today,
  forFamily = false,
  students,
  authors,
  filter,
  onChange,
  unread,
}: {
  today: string;
  students: readonly { id: string; name: string }[];
  /** Shown to administrators: one note per author, for the label. */
  authors?: readonly Evaluation[];
  forFamily?: boolean;
  filter: NoteFilter;
  onChange: (filter: NoteFilter) => void;
  unread?: number;
}) {
  const { t } = useLocale();
  const date = (
    <BoardDateFilter
      category="evaluations"
      today={today}
      value={filter.day}
      onChange={(day) => onChange({ ...filter, day })}
      unread={unread}
    />
  );
  // Staff: the date and a View students button that opens a search over
  // every student; administrators also get the teacher selector.
  if (!forFamily)
    return (
      <StaffNoteFilters
        date={date}
        students={students}
        teachers={authors?.map((author) => ({
          id: author.authorUid,
          name: authorLabel(author, t),
        }))}
        selection={filter}
        onChange={(names) => onChange({ ...filter, ...names })}
      />
    );
  return (
    <div className="board-filters">
      {date}
      <label>
        {t('Child', '孩子')}
        <select
          value={filter.studentId}
          onChange={(event) =>
            onChange({ ...filter, studentId: event.target.value })
          }
        >
          <option value="">{t('All children', '所有孩子')}</option>
          {students.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function EvaluationPanel({
  school,
  today,
  actorUid,
  isAdmin,
  students,
  writable,
  evaluations,
  failed,
}: {
  school: DocumentReference;
  today: string;
  actorUid: string;
  isAdmin: boolean;
  /** Every student, for names. */
  students: readonly Pick<SchoolStudent, 'id' | 'name' | 'englishName'>[];
  /** Who may get a note today: every active student. */
  writable: ReadonlySet<string>;
  evaluations: ReadonlyMap<string, Evaluation> | undefined;
  failed: boolean;
}) {
  const { t, w } = useLocale();
  const headingId = useId();
  const searchId = useId();
  const resultsId = useId();
  // Folded for everyone: notes and filters open under View notes.
  const [viewing, setViewing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<string>();
  const [editing, setEditing] = useState<Evaluation>();
  const [confirmingDelete, setConfirmingDelete] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'saved' | 'deleted' | 'failed'>();
  const [filter, setFilter] = useState(defaultFilter);
  const [history, setHistory] = useState<ReadonlyMap<string, Evaluation>>();
  const [historyFailed, setHistoryFailed] = useState(false);
  const past = viewing && filter.day !== 'today';
  useEffect(() => {
    if (!past) return;
    return watchStaffEvaluations(
      school,
      today,
      (next) => {
        setHistory(next);
        setHistoryFailed(false);
      },
      () => setHistoryFailed(true),
      true,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- school.path stands for school: a new reference to the same school must not resubscribe.
  }, [school.path, today, past]);
  const access = { school, actorUid, today, isAdmin };
  const roster = students
    .map((student) => ({
      id: student.id,
      name: noteStudentName(student),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  const names = new Map(roster.map(({ id, name }) => [id, name]));
  const nameOf = (id: string) => names.get(id) ?? t('Student', '学员');
  // Teachers see 园丁传信, the administrator 园丁悄悄话 (owner, 2026-12-28).
  // The names follow the wording pack (owner, 2026-12-28).
  const notesName = w('notes');
  const noteWord = w('noteWord');
  const candidates = adding ? roster.filter(({ id }) => writable.has(id)) : [];
  const matches = search.trim()
    ? candidates.filter(({ name }) => matchesName(name, search))
    : candidates;
  const source = !viewing ? undefined : past ? history : evaluations;
  const query = filter.search?.trim();
  const authorQuery = filter.authorSearch?.trim();
  const hasNameFilter = Boolean(
    filter.studentId || filter.authorUid || query || authorQuery,
  );
  const written = filterEvaluations(
    [...(source?.values() ?? [])],
    today,
    filter,
  )
    .filter(
      (item) =>
        (!query || matchesName(nameOf(item.studentId), query)) &&
        (!authorQuery || matchesName(authorLabel(item, t), authorQuery)),
    )
    .sort(
      (a, b) =>
        b.day.localeCompare(a.day) ||
        b.createdAt - a.createdAt ||
        a.studentId.localeCompare(b.studentId),
    );

  function changeFilter(next: NoteFilter) {
    // Keep the selected author's label when switching back from history.
    if (next.day === 'today' && !isAdmin) {
      setHistory(undefined);
      setHistoryFailed(false);
    }
    setFilter(next);
    setEditing(undefined);
    setConfirmingDelete(undefined);
    setStatus(undefined);
  }

  function closeAdding() {
    setAdding(false);
    setSearch('');
    setChosen(undefined);
  }

  async function remove(note: Evaluation) {
    setBusy(true);
    try {
      await deleteEvaluation(school, note);
      setStatus('deleted');
      setConfirmingDelete(undefined);
    } catch {
      setStatus('failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="panel board-panel evaluation-panel staff-notes"
      aria-labelledby={headingId}
    >
      <h2 id={headingId}>
        {isAdmin ? (
          adding ? (
            w('newNote')
          ) : (
            w('notes')
          )
        ) : (
          // Teachers see the playful name (owner, 2026-12-28).
          // Writing one sends a bee with the letter (owner, 2026-12-28).
          <FunTitle emoji={adding ? '🐝' : '💌'}>
            {adding ? w('newNote') : w('notes')}
          </FunTitle>
        )}
      </h2>
      {failed ? (
        <p role="alert">
          {t(
            'Teacher notes are unavailable. Refresh to try again.',
            `无法读取${notesName}，请刷新重试。`,
          )}
        </p>
      ) : !evaluations ? (
        <p role="status">{t('Loading…', '正在读取…')}</p>
      ) : (
        <>
          {!adding && (
            <div className="board-actions note-modes">
              <button
                type="button"
                className={viewing ? 'secondary-button' : 'primary-button'}
                disabled={busy}
                onClick={() => {
                  setStatus(undefined);
                  setEditing(undefined);
                  setConfirmingDelete(undefined);
                  setViewing(false);
                  setHistory(undefined);
                  setHistoryFailed(false);
                  setAdding(true);
                  setFilter(defaultFilter);
                }}
              >
                {w('addNote')}
              </button>
              <button
                type="button"
                className="secondary-button"
                aria-expanded={viewing}
                aria-controls={viewing ? resultsId : undefined}
                disabled={busy}
                onClick={() => {
                  setViewing(!viewing);
                  setEditing(undefined);
                  setConfirmingDelete(undefined);
                  setStatus(undefined);
                  setFilter(defaultFilter);
                  setHistory(undefined);
                  setHistoryFailed(false);
                }}
              >
                {viewing && !isAdmin
                  ? t('Hide notes', `收起${noteWord}`)
                  : t('View notes', `查看${noteWord}`)}
              </button>
            </div>
          )}

          {adding &&
            (chosen === undefined ? (
              <div className="evaluation-picker">
                {/* Cancel first, not after a long list of names, where it
                    is easy to tap by mistake (owner, 2026-12-28). */}
                <div className="evaluation-picker-head">
                  <label htmlFor={searchId} className="board-label">
                    {t('Search by student name', '搜索学生姓名')}
                  </label>
                  <FamilyHelp
                    label={t('Who can receive a note', `${noteWord}规则`)}
                  >
                    {t(
                      'Choose a student who checked in today, including one already picked up. Up to 2 notes per day, 200 characters each. Notes are kept for 7 days.',
                      `可给今天已签到或已签退的学生写${noteWord}。每人每天最多 2 条，每条最多 200 字，保留 7 天。`,
                    )}
                  </FamilyHelp>
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={closeAdding}
                  >
                    {t('Cancel', '取消')}
                  </button>
                </div>
                <input
                  id={searchId}
                  type="search"
                  value={search}
                  autoComplete="off"
                  placeholder={t('Enter a name', '输入学生姓名')}
                  onChange={(event) => setSearch(event.target.value)}
                />
                {candidates.length === 0 ? (
                  <p className="board-empty">
                    {t(
                      'No child has checked in today. A note can be written after check-in.',
                      `今天还没有签到的孩子，签到后才能写${notesName}。`,
                    )}
                  </p>
                ) : matches.length === 0 ? (
                  <p className="board-empty">
                    {t('No child matches that name.', '没有找到这个名字。')}
                  </p>
                ) : (
                  <ul className="evaluation-choices">
                    {matches.map(({ id, name }) => {
                      const count = notesOf(evaluations, id).length;
                      const full = count >= maxNotesPerDay;
                      return (
                        <li key={id}>
                          <button
                            className="secondary-button"
                            type="button"
                            disabled={full}
                            onClick={() => {
                              setChosen(id);
                            }}
                          >
                            <span>{name}</span>
                            {count === 0 && (
                              <span className="evaluation-taken">
                                {t('No notes today', '今天未写')}
                              </span>
                            )}
                            {count > 0 && (
                              <span className="evaluation-taken">
                                {full
                                  ? t('2 notes, full', '已满 2 条')
                                  : t(`${count} note`, `已有 ${count} 条`)}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : (
              <EvaluationForm
                {...access}
                student={{ id: chosen, name: nameOf(chosen) }}
                onClose={closeAdding}
                onSaved={() => {
                  setFilter(defaultFilter);
                  closeAdding();
                  setStatus('saved');
                }}
              />
            ))}
          {status && (
            <p
              className="pickup-status"
              role={status === 'failed' ? 'alert' : 'status'}
            >
              {status === 'saved' ? (
                t('Saved. The parents can read it.', '已保存，家长可以看到。')
              ) : status === 'deleted' ? (
                t('Deleted.', '已删除。')
              ) : (
                <SaveFailed />
              )}
            </p>
          )}
          {viewing && (
            <div id={resultsId} className="note-browser">
              <NoteFilters
                today={today}
                students={roster}
                authors={
                  isAdmin
                    ? noteAuthors([
                        ...(evaluations?.values() ?? []),
                        ...(history?.values() ?? []),
                      ])
                    : undefined
                }
                filter={filter}
                onChange={changeFilter}
              />
              {source && !(past && historyFailed) && (
                <BoardResults
                  noun={noteWord}
                  count={written.length}
                  day={filter.day}
                  onDay={(day) => changeFilter({ ...filter, day })}
                  onReset={
                    hasNameFilter
                      ? () => changeFilter(defaultFilter)
                      : undefined
                  }
                  disabled={busy}
                />
              )}
              {past && historyFailed ? (
                <p role="alert">
                  {t(
                    'Could not load earlier notes.',
                    `无法读取历史${notesName}。`,
                  )}
                </p>
              ) : !source ? (
                <p role="status">{t('Loading…', '正在读取…')}</p>
              ) : (
                <>
                  {written.length === 0 ? (
                    <p className="board-empty">
                      {hasNameFilter || past
                        ? t(
                            'No notes for this selection.',
                            `所选范围内没有${notesName}。`,
                          )
                        : t(
                            'No teacher notes today.',
                            `今天暂无${notesName}。`,
                          )}
                    </p>
                  ) : (
                    <ul className="board-list">
                      {written.map((evaluation) => {
                        const id = evaluation.studentId;
                        const key = evaluationKey(evaluation);
                        const own = evaluation.authorUid === actorUid;
                        const canManage =
                          isAdmin || (own && evaluation.day === today);
                        return (
                          <BoardEntry
                            key={key}
                            text={evaluation.text}
                            onFold={() =>
                              setConfirmingDelete((prev) =>
                                prev === key ? undefined : prev,
                              )
                            }
                            meta={
                              <>
                                <NoteTitle
                                  evaluation={evaluation}
                                  child={nameOf(id)}
                                  fun
                                  own={own && !isAdmin}
                                />
                                {' · '}
                                {past && (
                                  <BoardDay
                                    day={evaluation.day}
                                    today={today}
                                  />
                                )}{' '}
                                <SchoolTime at={evaluation.createdAt} />
                                {evaluation.editedByAdmin &&
                                  t(
                                    ' · Edited by administrator',
                                    ' · 管理员已修改',
                                  )}
                              </>
                            }
                          >
                            {canManage &&
                              (editing && evaluationKey(editing) === key ? (
                                <EvaluationForm
                                  {...access}
                                  original={editing}
                                  student={{ id, name: nameOf(id) }}
                                  onClose={() => setEditing(undefined)}
                                  onSaved={() => {
                                    setEditing(undefined);
                                    setStatus('saved');
                                  }}
                                />
                              ) : (
                                <div className="board-actions">
                                  {confirmingDelete === key ? (
                                    <>
                                      <button
                                        className="secondary-button board-delete-confirm"
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void remove(evaluation)}
                                      >
                                        {t('Confirm delete', '确认删除')}
                                      </button>
                                      <button
                                        className="secondary-button"
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          setConfirmingDelete(undefined)
                                        }
                                      >
                                        {t('Cancel', '取消')}
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        className="secondary-button"
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                          setConfirmingDelete(undefined);
                                          setStatus(undefined);
                                          closeAdding();
                                          setEditing(evaluation);
                                        }}
                                      >
                                        {t('Change', '修改')}
                                      </button>
                                      <button
                                        className="secondary-button board-delete"
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                          setStatus(undefined);
                                          setEditing(undefined);
                                          setConfirmingDelete(key);
                                        }}
                                      >
                                        {t('Delete', '删除')}
                                      </button>
                                    </>
                                  )}
                                </div>
                              ))}
                          </BoardEntry>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Keep all panels mounted so switching tabs preserves a partially entered
 * request, the selected dates and the request notification subscription. */
export function ParentBoard({
  attendanceLocked = false,
  school,
  uid,
  today,
  familyChildren,
  notifyOn,
}: {
  school: DocumentReference;
  notifyOn: boolean;
  uid: string;
  today: string;
  familyChildren: readonly { id: string; name: string }[];
  attendanceLocked?: boolean;
}) {
  const { t, w } = useLocale();
  const baseId = useId();
  // The whole strip can fold without resetting the active panel or its draft.
  const [active, setActive] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(true);
  const requests = useParentLeaveRequests(school, uid, notifyOn);
  const [announcements, setAnnouncements] = useState<Announcement[]>();
  const [announcementsFailed, setAnnouncementsFailed] = useState(false);
  const [evaluations, setEvaluations] = useState<Evaluation[]>();
  const [evaluationsFailed, setEvaluationsFailed] = useState(false);
  const [filter, setFilter] = useState(defaultFilter);
  const visible = filterEvaluations(evaluations ?? [], today, filter);
  const childKey = familyChildren
    .map(({ id }) => id)
    .sort()
    .join('/');

  useEffect(() => {
    setAnnouncements(undefined);
    setAnnouncementsFailed(false);
    return watchAnnouncements(school, today, 'parent', setAnnouncements, () =>
      setAnnouncementsFailed(true),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- school.path stands for school: a new reference to the same school must not resubscribe.
  }, [school.path, today]);

  useEffect(() => {
    setEvaluations(undefined);
    setFilter(defaultFilter);
    setEvaluationsFailed(false);
    return watchChildEvaluations(
      school,
      today,
      childKey ? childKey.split('/') : [],
      setEvaluations,
      () => setEvaluationsFailed(true),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- school.path stands for school: a new reference to the same school must not resubscribe.
  }, [school.path, today, childKey]);

  const cutoff = boardCutoff(today, 'readerAnnouncements');
  const recent = announcements?.filter(
    (item) => item.day >= cutoff && item.day <= today,
  );
  const announcementMarks = useBoardReadMarks(
    `${school.path}/announcements`,
    uid,
    recent?.map(announcementKey),
  );
  const evaluationMarks = useBoardReadMarks(
    `${school.path}/evaluations`,
    uid,
    evaluations?.map(evaluationKey),
  );
  const names = new Map(familyChildren.map(({ id, name }) => [id, name]));

  const earlierUnread = evaluations?.filter(
    (item) =>
      item.day < today &&
      item.day >= boardCutoff(today, 'evaluations') &&
      (!filter.studentId || item.studentId === filter.studentId) &&
      evaluationMarks.unread(evaluationKey(item)),
  ).length;
  const pending = Array.isArray(requests)
    ? requests.filter((request) => request.status === 'pending').length
    : 0;
  const tabs = [
    {
      // Playful names for families (owner, 2026-12-28).
      label: w('announcementsTab'),
      count: announcementMarks.unreadCount,
    },
    {
      label: w('notes'),
      count: evaluationMarks.unreadCount,
    },
    { label: w('leave'), count: pending },
  ];
  const total = tabs.reduce((sum, tab) => sum + tab.count, 0);
  function panel(index: number) {
    return {
      role: 'region',
      id: baseId + '-panel-' + index,
      'aria-labelledby': baseId + '-tab-' + index,
      hidden: !expanded || index !== active,
      className: 'parent-board-body',
    };
  }
  return (
    <section className="panel family-panel parent-board">
      <div className="parent-board-strip" data-folded={!expanded}>
        <button
          type="button"
          className="parent-board-fold"
          aria-expanded={expanded}
          aria-controls={baseId + '-sections'}
          aria-label={
            expanded
              ? w('parentBoardCollapse')
              : w('parentBoardExpand') +
                (total
                  ? t(
                      `, ${total} unread or pending`,
                      `，${total} 条未读或待审批`,
                    )
                  : '')
          }
          onClick={() => setExpanded((value) => !value)}
        >
          {!expanded && (
            <>
              <span>{w('parentBoard')}</span>
              {total > 0 && <span className="board-unread">{total}</span>}
            </>
          )}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <div hidden={!expanded} id={baseId + '-sections'}>
          <div
            className="parent-board-tabs"
            role="group"
            aria-label={w('parentBoard')}
          >
            {tabs.map(({ label, count }, index) => {
              const description =
                index === 2
                  ? t(`${count} pending`, `${count} 条待审批`)
                  : t(`${count} unread`, `${count} 条未读`);
              return (
                <button
                  type="button"
                  key={index}
                  id={baseId + '-tab-' + index}
                  aria-expanded={expanded && active === index}
                  aria-controls={baseId + '-panel-' + index}
                  aria-label={count ? label + ', ' + description : label}
                  onClick={() => setActive(active === index ? null : index)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    {index === 0 ? (
                      <path d="M4 8h4l11-4v16L8 16H4z M8 8v8m-3 0 2 5h3l-2-5 M21 10v4" />
                    ) : index === 1 ? (
                      <path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10l-5 3v-3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M8 9h8m-8 4h5" />
                    ) : (
                      <path d="M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z M8 3v4m8-4v4M3 10h18m-12 5 2 2 4-4" />
                    )}
                  </svg>
                  <span>{label}</span>
                  {count > 0 && (
                    <span className="board-unread" aria-hidden="true">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div {...panel(0)}>
        <FamilyHelp label={t('How long announcements show', '公告可查看多久')}>
          {t(
            'Announcements from the last 7 days, including today.',
            '可查看含今天在内的最近 7 天公告。',
          )}
        </FamilyHelp>
        {announcementsFailed ? (
          <p role="alert">
            {t(
              'Announcements are unavailable. Refresh to try again.',
              '无法读取公告，请刷新重试。',
            )}
          </p>
        ) : !recent ? (
          <p role="status">{t('Loading…', '正在读取…')}</p>
        ) : (
          <AnnouncementItems
            key={today}
            category="readerAnnouncements"
            announcements={recent}
            today={today}
            isNew={(announcement) =>
              announcementMarks.unread(announcementKey(announcement))
            }
            onOpen={(announcement) =>
              announcementMarks.markRead([announcementKey(announcement)])
            }
          />
        )}
      </div>
      <div {...panel(1)}>
        <FamilyHelp
          label={t('How long notes are kept', `${w('noteWord')}保留多久`)}
        >
          {t(
            'Notes are kept for 7 days, including today.',
            `${w('notes')}保留 7 天，含今天。`,
          )}
        </FamilyHelp>
        <NoteFilters
          forFamily
          today={today}
          students={familyChildren}
          filter={filter}
          onChange={setFilter}
          unread={earlierUnread}
        />
        {evaluations && !evaluationsFailed && (
          <BoardResults
            noun={w('noteWord')}
            count={visible.length}
            day={filter.day}
            unread={earlierUnread}
            onDay={(day) => setFilter({ ...filter, day })}
            onReset={
              filter.studentId ? () => setFilter(defaultFilter) : undefined
            }
          />
        )}
        {evaluationsFailed ? (
          <p role="alert">
            {t(
              'Teacher notes are unavailable. Refresh to try again.',
              `无法读取${w('notes')}，请刷新重试。`,
            )}
          </p>
        ) : !evaluations ? (
          <p role="status">{t('Loading…', '正在读取…')}</p>
        ) : visible.length === 0 ? (
          <p className="board-empty">
            {filter.day === 'today'
              ? t('No teacher notes today.', `今天暂无${w('notes')}。`)
              : t(
                  'No notes for this selection.',
                  `所选范围内没有${w('notes')}。`,
                )}
          </p>
        ) : (
          <ul className="board-list">
            {visible.map((evaluation) => {
              const key = evaluationKey(evaluation);
              return (
                <BoardEntry
                  key={key}
                  text={evaluation.text}
                  isNew={evaluationMarks.unread(key)}
                  onOpen={() => evaluationMarks.markRead([key])}
                  meta={
                    <>
                      <NoteTitle
                        evaluation={evaluation}
                        child={names.get(evaluation.studentId)}
                        fun
                      />
                      {' · '}
                      <BoardDay day={evaluation.day} today={today} />
                      {' · '}
                      <SchoolTime at={evaluation.createdAt} />
                      {evaluation.editedByAdmin &&
                        t(' · Edited by administrator', ' · 管理员已修改')}
                    </>
                  }
                />
              );
            })}
          </ul>
        )}
      </div>
      <div {...panel(2)}>
        <ParentLeaveRequests
          attendanceLocked={attendanceLocked}
          school={school}
          uid={uid}
          today={today}
          familyChildren={familyChildren}
          requests={requests}
        />
      </div>
    </section>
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
        'admin',
        (next) => {
          setAnnouncements(next);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- school.path stands for school: a new reference to the same school must not resubscribe.
    [school.path, today],
  );
  const cutoff = boardCutoff(today, 'announcements');
  return (
    <AnnouncementManager
      key={today}
      school={school}
      today={today}
      actorUid={actorUid}
      announcements={announcements?.filter((item) => item.day >= cutoff)}
      failed={failed}
    />
  );
}
