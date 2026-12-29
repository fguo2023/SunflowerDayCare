import { useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import { LeaveDetails } from './LeaveDetails';
import type { LeaveRequest } from './leaveRequests';
import type { StudentLeave } from './studentLeaves';
import { FunTitle } from '../../app/FunTitle';

export function TeacherLeaveToday({
  students,
  leaves,
  day,
}: {
  students: readonly { id: string; name: string; active: boolean }[];
  leaves: ReadonlyMap<string, StudentLeave> | 'failed' | undefined;
  day: string;
}) {
  const { locale, t, w } = useLocale();
  const listId = useId();
  const dates = (leave: StudentLeave) => {
    const at = (value: string, formats: typeof dayFormats) =>
      formats[locale].format(new Date(`${value}T00:00:00Z`));
    return leave.startDate === leave.endDate
      ? at(leave.startDate, dayFormats)
      : `${at(leave.startDate, rangeFormats)} – ${at(leave.endDate, rangeFormats)}`;
  };
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const rows = students.flatMap(({ id, name, active }) => {
    if (!active || !leaves || leaves === 'failed') return [];
    const leave = leaves.get(id);
    return leave ? [{ name, leave }] : [];
  });
  const allOpen = rows.every(({ leave }) => expanded.has(leave.studentId));

  function toggleStudent(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <section className="panel family-panel teacher-today-leave">
      <div className="teacher-leave-heading">
        <h2>
          <FunTitle emoji="🍃">{w('leaveToday')}</FunTitle>
          {rows.length > 0 && (
            <span className="teacher-leave-count">{rows.length}</span>
          )}
        </h2>
        {rows.length > 0 && (
          <button
            className="secondary-button"
            type="button"
            aria-controls={listId}
            onClick={() =>
              setExpanded(
                allOpen
                  ? new Set()
                  : new Set(rows.map(({ leave }) => leave.studentId)),
              )
            }
          >
            {allOpen
              ? t('Collapse all', '全部收起')
              : t('Expand all', '全部展开')}
          </button>
        )}
      </div>
      {leaves === 'failed' ? (
        <p role="alert">
          {t('Could not load today’s leave.', '无法读取今日请假记录。')}
        </p>
      ) : leaves === undefined ? (
        <p role="status">{t('Loading…', '正在读取…')}</p>
      ) : rows.length === 0 ? (
        <p className="pickup-status">
          {t('No students are on leave today.', '今天没有学员请假。')}
        </p>
      ) : (
        <ul id={listId} role="list" className="teacher-upcoming-list">
          {rows.map(({ name, leave }) => {
            const open = expanded.has(leave.studentId);
            const detailsId = listId + '-' + leave.id;
            return (
              <li key={leave.studentId} data-expanded={open}>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={detailsId}
                  onClick={() => toggleStudent(leave.studentId)}
                >
                  <span className="teacher-upcoming-name">{name}</span>
                  <span className="teacher-upcoming-dates">{dates(leave)}</span>
                  <span aria-hidden="true" className="leave-review-chevron" />
                </button>
                <div id={detailsId} hidden={!open}>
                  {open && (
                    <LeaveDetails
                      leave={leave}
                      today={day}
                      studentName={name}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const dayFormats = {
  en: new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  }),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  }),
};

/** Pending requests with a day from `day` to `days` days on. */
export function pendingWithinDays(
  requests: readonly LeaveRequest[],
  day: string,
  days = 7,
) {
  const [year, month, date] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month - 1, date + days))
    .toISOString()
    .slice(0, 10);
  return requests.filter(
    (request) =>
      request.status === 'pending' &&
      request.endDate >= day &&
      request.startDate <= last,
  );
}

// A range drops the weekday so the row stays on one line on a phone.
const rangeFormats = {
  en: new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }),
};

/**
 * Leave recorded for the next seven days, under today's list, so teachers
 * can plan ahead (owner, 2026-12-29), with the parents' requests still
 * awaiting the administrator. Read only, like today's list.
 */
export function TeacherLeaveUpcoming({
  students,
  leaves,
  pending,
  day,
  defaultOpen = false,
}: {
  students: readonly { id: string; name: string; active: boolean }[];
  leaves: readonly StudentLeave[] | 'failed' | undefined;
  /** Pending requests in the same window; teachers cannot decide them. */
  pending: undefined | readonly LeaveRequest[] | 'failed';
  day: string;
  /** Starts folded; tests may start it open. */
  defaultOpen?: boolean;
}) {
  const { locale, t } = useLocale();
  const listId = useId();
  const [open, setOpen] = useState<string>();
  const [folded, setFolded] = useState(!defaultOpen);
  const names = new Map(
    students.filter(({ active }) => active).map(({ id, name }) => [id, name]),
  );
  const rows = [
    ...(leaves && leaves !== 'failed'
      ? leaves.map((leave) => ({ leave, pending: false as const }))
      : []),
    ...(pending && pending !== 'failed'
      ? pending.map((request) => ({ leave: request, pending: true as const }))
      : []),
  ]
    .flatMap((row) => {
      const name = names.get(row.leave.studentId);
      return name
        ? [
            {
              ...row,
              name,
              key: (row.pending ? 'request-' : 'leave-') + row.leave.id,
            },
          ]
        : [];
    })
    .sort(
      (a, b) =>
        a.leave.startDate.localeCompare(b.leave.startDate) ||
        a.name.localeCompare(b.name) ||
        a.key.localeCompare(b.key),
    );
  const format = (value: string) =>
    dayFormats[locale].format(new Date(`${value}T00:00:00Z`));
  const formatRange = (value: string) =>
    rangeFormats[locale].format(new Date(`${value}T00:00:00Z`));

  const byDate = new Map<string, typeof rows>();
  for (const row of rows) {
    // A pending request can have started before today.
    const date = row.leave.startDate < day ? day : row.leave.startDate;
    const group = byDate.get(date);
    if (group) group.push(row);
    else byDate.set(date, [row]);
  }
  const pendingCount = rows.filter((row) => row.pending).length;
  const loaded = Array.isArray(leaves) && Array.isArray(pending);
  const waiting = leaves === undefined || pending === undefined;
  const pendingFailed = pending === 'failed';
  return (
    <section className="panel family-panel teacher-today-leave teacher-upcoming-leave">
      {/* Folded until opened (owner, 2026-12-29); the count shows first. */}
      <div className="teacher-leave-heading">
        <h2>{t('Leave in the next 7 days', '未来 7 天请假')}</h2>
        <button
          className="secondary-button"
          type="button"
          aria-expanded={!folded}
          aria-controls={listId + '-body'}
          onClick={() => {
            setFolded(!folded);
            setOpen(undefined);
          }}
        >
          {folded
            ? loaded
              ? t(`Show (${rows.length})`, `展开（${rows.length}）`)
              : t('Show', '展开')
            : t('Hide', '收起')}
        </button>
      </div>
      {pendingFailed && leaves !== 'failed' && (
        <p role="alert">
          {t('Could not load pending requests.', '无法读取待审批的请假申请。')}
        </p>
      )}
      {loaded && pendingCount > 0 && (
        <p className="teacher-week-summary">
          {t(
            `${rows.length - pendingCount} recorded · ${pendingCount} pending`,
            `已登记 ${rows.length - pendingCount} 条 · 待审批 ${pendingCount} 条`,
          )}
        </p>
      )}
      <div id={listId + '-body'} hidden={folded}>
        {!folded && (
          <>
            {leaves === 'failed' ? (
              <p role="alert">
                {t('Could not load upcoming leave.', '无法读取未来请假记录。')}
              </p>
            ) : waiting ? (
              <p role="status">{t('Loading…', '正在读取…')}</p>
            ) : rows.length === 0 ? (
              !pendingFailed && (
                <p className="pickup-status">
                  {t(
                    'No leave is recorded for the next 7 days.',
                    '未来 7 天没有学员请假。',
                  )}
                </p>
              )
            ) : (
              <div className="teacher-week">
                {Array.from(byDate, ([date, entries]) => (
                  <section key={date} className="teacher-week-day">
                    <h3>
                      <time dateTime={date}>
                        {date === day ? t('Today', '今天') : format(date)}
                      </time>
                    </h3>
                    <ul role="list" className="teacher-upcoming-list">
                      {entries.map((row) => {
                        const { name, leave, key } = row;
                        const expanded = open === key;
                        const detailsId = listId + '-' + key;
                        const dates = `${formatRange(leave.startDate)} – ${formatRange(leave.endDate)}`;
                        return (
                          <li key={key} data-expanded={expanded}>
                            <button
                              type="button"
                              aria-expanded={expanded}
                              aria-controls={detailsId}
                              onClick={() =>
                                setOpen(expanded ? undefined : key)
                              }
                            >
                              <span className="teacher-week-student">
                                <span className="teacher-upcoming-name">
                                  {name}
                                </span>
                                {leave.startDate !== leave.endDate && (
                                  <span className="teacher-upcoming-dates">
                                    {dates}
                                  </span>
                                )}
                              </span>
                              {row.pending ? (
                                <span className="teacher-upcoming-pending">
                                  {t('Awaiting approval', '待审批')}
                                </span>
                              ) : (
                                <span className="teacher-week-approved">
                                  {t('Recorded', '已登记')}
                                </span>
                              )}
                              <span
                                aria-hidden="true"
                                className="leave-review-chevron"
                              />
                            </button>
                            <div id={detailsId} hidden={!expanded}>
                              {expanded &&
                                (row.pending ? (
                                  <div className="attendance-leave">
                                    <p>
                                      {leave.reason.trim() ||
                                        t('No reason given', '未填写原因')}
                                    </p>
                                    <p className="pickup-status">
                                      {t(
                                        'A parent’s request, waiting for the administrator.',
                                        '家长申请，等待管理员审批。',
                                      )}
                                    </p>
                                  </div>
                                ) : (
                                  <LeaveDetails
                                    leave={row.leave}
                                    today={day}
                                    studentName={name}
                                  />
                                ))}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
