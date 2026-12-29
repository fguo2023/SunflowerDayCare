import type { DocumentReference } from 'firebase/firestore';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { daysBetween } from '../admin/schoolCalendar';
import { StudentPicker } from '../admin/StudentPicker';
import { formatClockTime } from '../../app/clockFormat';
import { useLocale } from '../../app/locale';
import { leaveDates, LeaveRequestStatus } from '../pickup/ParentLeaveRequests';
import { schoolZoneAbbreviation } from '../pickup/SchoolTime';
import { schoolTimeZone } from '../pickup/schoolPickupTime';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';
import { ProgramBadge } from './ProgramBadge';
import { useStudentEnrollments } from './ProgramDayPanel';
import { EarlyReturnAction } from './EarlyReturnAction';
import { useAttendanceLock } from './useAttendanceLock';
import {
  AdminLeaveActions,
  ExpiredLeavesPanel,
  useStudentLeaves,
} from './StudentLeavePanel';
import {
  leavePastDays,
  leaveRetentionCutoff,
  leaveWindow,
  returnFromLeave,
  type LeaveRange,
  type StudentLeave,
} from './studentLeaves';
import type { EnrollmentMap } from './studentPrograms';
import {
  decideLeaveRequest,
  deleteDeclinedLeaveRequest,
  deleteExpiredLeaveRequest,
  LeaveRequestAnsweredError,
  loadRequestsPastRetention,
  maxLeaveReplyLength,
  type LeaveRequest,
} from './leaveRequests';

const submittedDayFormats = {
  en: new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: schoolTimeZone,
  }),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    timeZone: schoolTimeZone,
  }),
};

/** The months, YYYY-MM, a request's days fall in. */
export function requestMonths(request: { startDate: string; endDate: string }) {
  const months: string[] = [];
  let [year, month] = request.startDate.slice(0, 7).split('-').map(Number);
  const last = request.endDate.slice(0, 7);
  for (let guard = 0; guard < 24; guard += 1) {
    const value = `${year}-${String(month).padStart(2, '0')}`;
    months.push(value);
    if (value >= last) break;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

/**
 * The requests shown for a month ('' for all) and a student ('' for all).
 * A request spanning two months shows under both.
 */
export function filterLeaveRequests<
  T extends { studentId: string; startDate: string; endDate: string },
>(requests: readonly T[], month: string, studentId: string) {
  return requests.filter(
    (request) =>
      (!month || requestMonths(request).includes(month)) &&
      (!studentId || request.studentId === studentId),
  );
}

type RequestFilter = { month: string; studentId: string };
const noFilter: RequestFilter = { month: '', studentId: '' };
const isFiltered = ({ month, studentId }: RequestFilter) =>
  month !== '' || studentId !== '';

/**
 * One compact row: a month and a student (searchable, with class badges),
 * offering only those that appear in the list it filters.
 */
function LeaveRequestFilter({
  label,
  requests,
  students,
  programs,
  studentName,
  value,
  onChange,
}: {
  label: string;
  requests: readonly LeaveRange[];
  students: readonly { id: string; name: string }[];
  programs: EnrollmentMap | undefined;
  studentName: (studentId: string) => string;
  value: RequestFilter;
  onChange: (value: RequestFilter) => void;
}) {
  const { t } = useLocale();
  const [choosing, setChoosing] = useState(false);
  const [search, setSearch] = useState('');
  // The chosen month stays listed even when it has no leave yet.
  const months = [
    ...new Set([
      ...requests.flatMap(requestMonths),
      ...(value.month ? [value.month] : []),
    ]),
  ]
    .sort()
    .reverse();
  const requested = new Set(requests.map((request) => request.studentId));
  const pickable = students.filter(({ id }) => requested.has(id));
  const known = new Set(pickable.map(({ id }) => id));
  for (const id of requested) {
    if (!known.has(id)) pickable.push({ id, name: studentName(id) });
  }
  const searchLabel = t('Search or select a student', '搜索或选择学员');
  function closePicker() {
    setChoosing(false);
    setSearch('');
  }
  return (
    <div className="leave-request-filters" role="group" aria-label={label}>
      <div
        className="leave-request-search"
        onMouseDown={(event) => {
          // Keep focus inside the picker on browsers that don't focus tapped buttons.
          if (event.target instanceof Element && event.target.closest('button'))
            event.preventDefault();
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) closePicker();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') closePicker();
        }}
      >
        {value.studentId ? (
          <button
            type="button"
            className="leave-selected-student"
            aria-label={t(
              `Remove student filter: ${studentName(value.studentId)}`,
              `取消学员筛选：${studentName(value.studentId)}`,
            )}
            onClick={() => onChange({ ...value, studentId: '' })}
          >
            <span className="student-picker-name">
              {studentName(value.studentId)}
            </span>
            <ProgramBadge programs={programs} studentId={value.studentId} />
            <span aria-hidden="true">×</span>
          </button>
        ) : (
          <label className="leave-student-search-field">
            <input
              type="search"
              autoComplete="off"
              aria-label={searchLabel}
              placeholder={t('All students', '全部学员')}
              value={search}
              onFocus={() => setChoosing(true)}
              onClick={() => setChoosing(true)}
              onChange={(event) => {
                setSearch(event.currentTarget.value);
                setChoosing(true);
              }}
            />
          </label>
        )}
        {choosing && (
          <StudentPicker
            searchText={search}
            students={pickable}
            programs={programs}
            emptyLabel={t('No requests yet.', '暂无请假申请。')}
            onChange={(chosen) => {
              closePicker();
              onChange({ ...value, studentId: chosen });
            }}
          />
        )}
      </div>
      <select
        aria-label={t('Month', '月份')}
        value={value.month}
        onChange={(event) =>
          onChange({ ...value, month: event.currentTarget.value })
        }
      >
        <option value="">{t('All months', '全部月份')}</option>
        {months.map((month) => (
          <option key={month} value={month}>
            {month}
          </option>
        ))}
      </select>
      {isFiltered(value) && (
        <button
          className="leave-filter-clear"
          type="button"
          onClick={() => onChange(noFilter)}
        >
          {t('Show all', '显示全部')}
        </button>
      )}
    </div>
  );
}

type LeaveRecord = LeaveRange & {
  status: LeaveRequest['status'] | 'staff';
  request?: LeaveRequest;
  recorded?: StudentLeave;
};

/** One row per leave. The approved request retains its original dates;
 * the displayed duration and month filter follow the staff corrections. */
export function combineLeaveRecords(
  answered: readonly LeaveRequest[],
  leaves: readonly StudentLeave[],
): LeaveRecord[] {
  const byId = new Map(leaves.map((leave) => [leave.id, leave]));
  const rows: LeaveRecord[] = answered.map((request) => {
    const recorded = request.leaveId ? byId.get(request.leaveId) : undefined;
    if (recorded) byId.delete(recorded.id);
    const { startDate, endDate } = recorded ?? request;
    return {
      id: 'request-' + request.id,
      studentId: request.studentId,
      status: request.status,
      startDate,
      endDate,
      request,
      recorded,
    };
  });
  for (const leave of byId.values()) {
    rows.push({
      ...leave,
      id: 'staff-' + leave.id,
      status: 'staff',
      recorded: leave,
    });
  }
  return rows.sort(
    (a, b) =>
      b.startDate.localeCompare(a.startDate) || a.id.localeCompare(b.id),
  );
}

type ReviewGroup = 'waiting' | 'overdue' | 'answered';

/** Waiting stays visible. The two review lists start closed and each
 * manages its own search. Closing a section restores its full list.
 */
function LeaveRequestSection<T extends LeaveRange>({
  kind,
  title,
  requests,
  filterRequests = requests,
  defaultMonth = '',
  onClose,
  students,
  studentName,
  programs,
  children,
}: {
  kind: ReviewGroup;
  title: string;
  requests: readonly T[];
  filterRequests?: readonly LeaveRange[];
  /** The month the filter starts on, and returns to on closing ('' for all). */
  defaultMonth?: string;
  onClose?: () => void;
  students: readonly { id: string; name: string }[];
  studentName: (id: string) => string;
  programs: EnrollmentMap | undefined;
  children: (shown: readonly T[], filter: RequestFilter) => ReactNode;
}) {
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const initialFilter: RequestFilter = { month: defaultMonth, studentId: '' };
  const [filter, setFilter] = useState(initialFilter);
  const waiting = kind === 'waiting';
  const count = requests.length;
  const shown = isFiltered(filter)
    ? filterLeaveRequests(requests, filter.month, filter.studentId)
    : requests;
  const label = (
    <>
      <span>{title}</span>
      <span className="leave-review-count">{count}</span>
    </>
  );
  const toggle = (
    <button
      type="button"
      className={waiting ? 'leave-review-filter-button' : 'leave-review-toggle'}
      aria-expanded={open}
      aria-controls={waiting ? id + '-filters' : id + '-body'}
      onClick={() => {
        setOpen(!open);
        if (open) {
          setFilter(initialFilter);
          onClose?.();
        }
      }}
    >
      {waiting
        ? open
          ? t('Close filters', '收起筛选')
          : t('Filter', '筛选')
        : label}
      <span aria-hidden="true" className="leave-review-chevron" />
    </button>
  );
  return (
    <section
      className="leave-review"
      data-review={kind}
      aria-labelledby={`${id}-title`}
    >
      {waiting ? (
        <div className="leave-review-waiting">
          <h3 id={`${id}-title`}>{label}</h3>
          {(count > 0 || open) && toggle}
        </div>
      ) : (
        <h3 id={`${id}-title`}>{toggle}</h3>
      )}
      <div
        id={`${id}-body`}
        className="leave-review-body"
        hidden={!waiting && !open}
      >
        <div id={id + '-filters'} hidden={!open}>
          {open && (filterRequests.length > 0 || isFiltered(filter)) && (
            <LeaveRequestFilter
              label={title}
              requests={filterRequests}
              students={students}
              programs={programs}
              studentName={studentName}
              value={filter}
              onChange={setFilter}
            />
          )}
        </div>
        {(waiting || open) && (
          <>
            {isFiltered(filter) && (
              <p role="status" className="pickup-status">
                {t(
                  `Showing ${shown.length} of ${count}`,
                  `筛选结果：${shown.length} / ${count} 条`,
                )}
              </p>
            )}
            {children(shown, filter)}
          </>
        )}
      </div>
    </section>
  );
}

export function pendingLeaveRequestCount(
  requests: readonly LeaveRequest[] | 'failed' | undefined,
) {
  return Array.isArray(requests)
    ? requests.filter(({ status }) => status === 'pending').length
    : 0;
}

/** The end date is inclusive. Only unanswered requests need review. */
export function groupLeaveRequests(
  requests: readonly LeaveRequest[],
  today: string,
) {
  const waiting: LeaveRequest[] = [];
  const overdue: LeaveRequest[] = [];
  const answered: LeaveRequest[] = [];
  for (const request of requests) {
    if (request.status !== 'pending') answered.push(request);
    else if (request.endDate < today) overdue.push(request);
    else waiting.push(request);
  }
  return { waiting, overdue, answered };
}

/**
 * Administrator: parents' leave requests. Approving records the leave in the
 * same step; declining leaves attendance alone. Either can carry a reply the
 * parent sees.
 */
export function AdminLeaveRequests({
  school,
  adminUid,
  today,
  requests,
  students,
  studentName,
  parentName,
}: {
  school: DocumentReference;
  adminUid: string;
  today: string;
  requests: readonly LeaveRequest[] | 'failed' | undefined;
  /** Include inactive students so their past records remain searchable. */
  students: readonly { id: string; name: string; active?: boolean }[];
  studentName: (studentId: string) => string;
  parentName: (uid: string) => string;
}) {
  const { t, w } = useLocale();
  const id = useId();
  const enrollments = useStudentEnrollments(school);
  const programs = enrollments instanceof Map ? enrollments : undefined;
  // Both staff entries and leave recorded on approval use the same listener.
  const leaves = useStudentLeaves(school, leaveRetentionCutoff(today));
  // Before the early returns: hooks run in the same order on every render.
  const dayLock = useAttendanceLock(school, today);
  const [deleted, setDeleted] = useState(false);
  const [declinedDeleted, setDeclinedDeleted] = useState(false);
  const [answeredStatus, setAnsweredStatus] = useState<
    'all' | 'approved' | 'declined' | 'staff'
  >('all');
  // Requests a year past their last day, read once from the server; they
  // are listed only once a filter is chosen.
  const [expired, setExpired] = useState<LeaveRequest[] | 'failed'>();
  const [expiredRead, setExpiredRead] = useState(0);
  useEffect(() => {
    let current = true;
    loadRequestsPastRetention(school, today).then(
      (list) => current && setExpired(list),
      () => current && setExpired('failed'),
    );
    return () => {
      current = false;
    };
  }, [school, today, expiredRead]);
  if (requests === undefined)
    return (
      <p role="status">{t('Loading leave requests…', '正在读取请假消息…')}</p>
    );
  if (requests === 'failed')
    return (
      <p role="alert">
        {t(
          'Could not load leave requests. Check the connection and reload.',
          '无法读取请假消息，请检查网络后刷新页面。',
        )}
      </p>
    );
  // Only answered records past the retention cutoff use a separate server read.
  const expiredList = Array.isArray(expired) ? expired : [];
  const touchesToday = (range: { startDate: string; endDate: string }) =>
    Boolean(dayLock) && range.startDate <= today && range.endDate >= today;
  const groups = groupLeaveRequests(requests, today);
  const cutoff = leaveRetentionCutoff(today);
  const recordedLeaves = Array.isArray(leaves)
    ? leaves.filter((leave) => leave.endDate > cutoff)
    : [];
  const records = combineLeaveRecords(groups.answered, recordedLeaves);
  const filters = { students, programs, studentName };
  const renderPending = (request: LeaveRequest) => (
    <PendingRequest
      locked={touchesToday(request)}
      key={request.id}
      today={today}
      school={school}
      adminUid={adminUid}
      request={request}
      studentName={studentName(request.studentId)}
      parentName={parentName(request.parentUid)}
      programs={programs}
    />
  );
  return (
    <section
      className="panel admin-leave-requests"
      aria-labelledby={`${id}-heading`}
    >
      <h2 id={`${id}-heading`}>{w('leaveRequests')}</h2>
      <p className="pickup-status">
        {t(
          'Check each request with the family. Approving records the leave; the parent sees the answer and any reply.',
          '与家长核对后审批。同意后自动登记请假；家长端会看到审批结果和回复。',
        )}
      </p>

      <LeaveRequestSection
        {...filters}
        kind="waiting"
        title={t('Waiting', '待审批')}
        requests={groups.waiting}
      >
        {(waiting) =>
          waiting.length === 0 ? (
            <p className="pickup-status">
              {t('No requests waiting.', '暂无待审批的请假申请。')}
            </p>
          ) : (
            <ul className="leave-request-list" role="list">
              {waiting.map(renderPending)}
            </ul>
          )
        }
      </LeaveRequestSection>
      <LeaveRequestSection
        {...filters}
        kind="overdue"
        title={t('View overdue requests', '查看到期申请')}
        requests={groups.overdue}
      >
        {(overdue) =>
          overdue.length === 0 ? (
            <p className="pickup-status">
              {t('No overdue requests.', '暂无到期申请。')}
            </p>
          ) : (
            <>
              <p className="pickup-status leave-request-expired-note">
                {t(
                  'These dates have passed without a decision. Approve to record the leave or decline to keep the absence.',
                  '请假日期已过，仍未审批。同意会补登记请假，不同意则按缺席统计。',
                )}
              </p>
              <ul className="leave-request-list" role="list">
                {overdue.map(renderPending)}
              </ul>
            </>
          )
        }
      </LeaveRequestSection>
      <LeaveRequestSection
        {...filters}
        kind="answered"
        title={t('Leave records', '请假记录')}
        // Starts on this month; Show all lists every month (owner, 2026-12-29).
        defaultMonth={today.slice(0, 7)}
        onClose={() => setAnsweredStatus('all')}
        requests={records}
        filterRequests={[...records, ...expiredList]}
      >
        {(answeredAll, filter) => {
          const answered =
            answeredStatus === 'all'
              ? answeredAll
              : answeredAll.filter(
                  (request) => request.status === answeredStatus,
                );
          const statusCount = (status: LeaveRecord['status']) =>
            answeredAll.filter((request) => request.status === status).length;
          return (
            <>
              {leaves === 'failed' && (
                <p role="alert">
                  {t(
                    'Could not read recorded leave.',
                    '无法读取已登记的请假。',
                  )}
                </p>
              )}
              {leaves === undefined && (
                <p role="status">
                  {t('Loading leave records…', '正在读取请假记录…')}
                </p>
              )}
              {(answeredAll.length > 0 || answeredStatus !== 'all') && (
                <div
                  className="leave-status-filter"
                  role="group"
                  aria-label={t('Decision', '审批结果')}
                >
                  {(
                    [
                      ['all', t('All', '全部'), answeredAll.length],
                      [
                        'staff',
                        t('Staff entry', '园方登记'),
                        statusCount('staff'),
                      ],
                      [
                        'approved',
                        t('Approved', '已同意'),
                        statusCount('approved'),
                      ],
                      [
                        'declined',
                        t('Not approved', '未同意'),
                        statusCount('declined'),
                      ],
                    ] as const
                  ).map(([value, label, count]) => (
                    <button
                      key={value}
                      type="button"
                      className="leave-status-filter-button"
                      aria-pressed={answeredStatus === value}
                      onClick={() => setAnsweredStatus(value)}
                    >
                      {label} {count}
                    </button>
                  ))}
                </div>
              )}
              {answered.length === 0 && Array.isArray(leaves) ? (
                <p className="pickup-status">
                  {t('No matching records.', '暂无符合条件的记录。')}
                </p>
              ) : (
                answered.length > 0 && (
                  <ul className="leave-request-list" role="list">
                    {answered.map((row) => {
                      const { request, recorded, studentId } = row;
                      const name = studentName(studentId);
                      return (
                        <li
                          key={row.id}
                          className="leave-request"
                          data-status={row.status}
                        >
                          <LeaveRequestFold
                            request={row}
                            studentName={name}
                            showStatus
                          >
                            {request && (
                              <RequestSummary
                                request={request}
                                studentName={name}
                                parentName={parentName(request.parentUid)}
                                programs={programs}
                              />
                            )}
                            {request?.reply && (
                              <p className="leave-request-reply">
                                {t(
                                  `Reply: ${request.reply}`,
                                  `回复：${request.reply}`,
                                )}
                              </p>
                            )}
                            {recorded && touchesToday(recorded) && (
                              <p className="pickup-status">
                                {t(
                                  'Today’s leave is locked.',
                                  '今日请假记录已锁定。',
                                )}
                              </p>
                            )}
                            {recorded && !touchesToday(recorded) && (
                              <RecordedLeave
                                attendanceLocked={Boolean(dayLock)}
                                school={school}
                                adminUid={adminUid}
                                leave={recorded}
                                request={request}
                                studentName={name}
                                today={today}
                                leaves={recordedLeaves}
                                canReturn={
                                  recorded.endDate >= today &&
                                  students.some(
                                    (student) =>
                                      student.id === studentId &&
                                      student.active !== false,
                                  )
                                }
                                onDeleted={() => setDeleted(true)}
                              />
                            )}
                            {request?.status === 'declined' &&
                              !touchesToday(request) && (
                                <DeclinedRequestDelete
                                  school={school}
                                  adminUid={adminUid}
                                  request={request}
                                  studentName={name}
                                  onDeleted={() => setDeclinedDeleted(true)}
                                />
                              )}
                          </LeaveRequestFold>
                        </li>
                      );
                    })}
                  </ul>
                )
              )}
              {deleted && (
                <p role="status">{t('Leave deleted.', '请假已删除。')}</p>
              )}
              {declinedDeleted && (
                <p role="status">
                  {t(
                    'Declined request deleted; it no longer shows on the parent page.',
                    '未同意的申请已删除，家长端也不再显示。',
                  )}
                </p>
              )}
              <details className="leave-retention">
                <summary>
                  {t('Records kept for a year', '保留满一年的记录')}
                </summary>
                <ExpiredLeavesPanel school={school} actorUid={adminUid} />
                <RequestsPastRetention
                  school={school}
                  adminUid={adminUid}
                  expired={expired}
                  shown={
                    isFiltered(filter)
                      ? filterLeaveRequests(
                          expiredList,
                          filter.month,
                          filter.studentId,
                        )
                      : undefined
                  }
                  studentName={studentName}
                  parentName={parentName}
                  programs={programs}
                  onChanged={() => setExpiredRead((value) => value + 1)}
                />
              </details>
            </>
          );
        }}
      </LeaveRequestSection>
    </section>
  );
}

/**
 * The leave an approved request recorded. Its dates and reason are shown
 * only when they differ from the request: staff may have corrected the
 * reason or shortened it with an early return. The
 * administrator can correct the reason or delete it here (owner, 2026-12-25).
 */
function RecordedLeave({
  attendanceLocked,
  today,
  leaves,
  canReturn,
  school,
  adminUid,
  leave,
  request,
  studentName,
  onDeleted,
}: {
  attendanceLocked: boolean;
  school: DocumentReference;
  adminUid: string;
  leave: StudentLeave;
  today: string;
  leaves: StudentLeave[];
  canReturn: boolean;
  request?: LeaveRequest;
  studentName: string;
  onDeleted: () => void;
}) {
  const { locale, t } = useLocale();
  const reason = leave.reason.trim();
  // Shown only once it differs from the request, to keep the row short.
  const changed =
    !request ||
    leave.startDate !== request.startDate ||
    leave.endDate !== request.endDate ||
    reason !== request.reason.trim();
  return (
    <div className="leave-request-recorded">
      {changed && (
        <p className="pickup-status">
          {request && t('Now recorded: ', '现登记为：')}
          {leaveDates(locale, leave, 'full')}
          {' · '}
          {reason
            ? t(`Reason: ${reason}`, `原因：${reason}`)
            : t('No reason given', '未填写原因')}
        </p>
      )}
      {canReturn && (
        <EarlyReturnAction
          className="leave-action-button"
          name={studentName}
          leave={leave}
          today={today}
          onReturn={(returnDay) =>
            returnFromLeave(school, leave.studentId, leaves, today, returnDay)
          }
        />
      )}
      <AdminLeaveActions
        attendanceLocked={attendanceLocked}
        school={school}
        actorUid={adminUid}
        leave={leave}
        studentName={studentName}
        editDates
        onDeleted={onDeleted}
      />
    </div>
  );
}

/**
 * A declined request recorded no leave, so the administrator may delete it
 * at any time (owner, 2026-12-25). The parent's list drops it; one activity
 * entry is written.
 */
function DeclinedRequestDelete({
  school,
  adminUid,
  request,
  studentName,
  onDeleted,
}: {
  school: DocumentReference;
  adminUid: string;
  request: LeaveRequest;
  studentName: string;
  onDeleted: () => void;
}) {
  const { locale, t } = useLocale();
  const [failed, setFailed] = useState(false);
  const dates = leaveDates(locale, request, 'full');
  return (
    <div className="admin-leave-actions">
      <AttendanceConfirmationAction
        className="leave-action-button leave-action-danger"
        label={t(
          `Delete the declined request ${dates} for ${studentName}`,
          `删除 ${studentName} ${dates} 未同意的请假申请`,
        )}
        question={t('Delete this declined request?', '删除这条未同意的申请？')}
        instruction={t(
          'It disappears from the parent page too. Attendance does not change. This is recorded in the activity log and cannot be undone.',
          '删除后家长端也不再显示，出勤不受影响。此操作记入操作记录，无法恢复。',
        )}
        confirmLabel={t('Delete request', '删除申请')}
        onConfirm={() => {
          setFailed(false);
          deleteDeclinedLeaveRequest(school, adminUid, request.id).then(
            onDeleted,
            () => setFailed(true),
          );
        }}
      >
        {t('Delete', '删除')}
      </AttendanceConfirmationAction>
      {failed && (
        <span role="alert">
          {t(
            'Could not delete the request. Please try again.',
            '无法删除申请，请重试。',
          )}
        </span>
      )}
    </div>
  );
}

/** Calendar days a request covers, first and last day included. */
/**
 * Teacher: the administrator's Waiting and Leave records sections, read
 * only (owner, 2026-12-29). Teachers read pending requests and recorded
 * leave; answered requests and parents' names stay with the administrator.
 */
export function TeacherLeaveReview({
  school,
  today,
  pending,
  students,
  studentName,
}: {
  school: DocumentReference;
  today: string;
  pending: readonly LeaveRequest[] | 'failed' | undefined;
  students: readonly { id: string; name: string; active?: boolean }[];
  studentName: (studentId: string) => string;
}) {
  const { locale, t, w } = useLocale();
  const id = useId();
  const enrollments = useStudentEnrollments(school);
  const programs = enrollments instanceof Map ? enrollments : undefined;
  const leaves = useStudentLeaves(school, leaveRetentionCutoff(today));
  const filters = { students, programs, studentName };
  const waiting = Array.isArray(pending)
    ? [...pending].sort(
        (a, b) =>
          a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id),
      )
    : [];
  const cutoff = leaveRetentionCutoff(today);
  const records = Array.isArray(leaves)
    ? leaves
        .filter((leave) => leave.endDate > cutoff)
        .sort(
          (a, b) =>
            b.startDate.localeCompare(a.startDate) || a.id.localeCompare(b.id),
        )
    : [];
  return (
    <section
      className="panel admin-leave-requests"
      aria-labelledby={`${id}-heading`}
    >
      <h2 id={`${id}-heading`}>{t('Leave requests', '请假消息')}</h2>
      <p className="pickup-status">
        {t(
          'Read only. The administrator decides requests and changes leave.',
          '仅供查看，由管理员审批申请和修改请假。',
        )}
      </p>
      <LeaveRequestSection
        {...filters}
        kind="waiting"
        title={t('Waiting', '待审批')}
        requests={waiting}
      >
        {(shown) =>
          pending === 'failed' ? (
            <p role="alert">
              {t(
                'Could not load leave requests awaiting approval.',
                '无法读取待审批的请假申请。',
              )}
            </p>
          ) : pending === undefined ? (
            <p role="status">{t('Loading…', '正在读取…')}</p>
          ) : shown.length === 0 ? (
            <p className="pickup-status">
              {t('No requests waiting.', '暂无待审批的请假申请。')}
            </p>
          ) : (
            <ul className="leave-request-list" role="list">
              {shown.map((request) => (
                <li
                  key={request.id}
                  className="leave-request"
                  data-status="pending"
                >
                  <LeaveRequestFold
                    request={request}
                    studentName={studentName(request.studentId)}
                  >
                    <RequestSummary
                      request={request}
                      studentName={studentName(request.studentId)}
                      parentName={t('Parent', '家长')}
                      programs={programs}
                      expired={request.endDate < today}
                    />
                  </LeaveRequestFold>
                </li>
              ))}
            </ul>
          )
        }
      </LeaveRequestSection>
      <LeaveRequestSection
        {...filters}
        kind="answered"
        title={t('Leave records', '请假记录')}
        defaultMonth={today.slice(0, 7)}
        requests={records}
      >
        {(shown) =>
          leaves === 'failed' ? (
            <p role="alert">
              {t('Could not read leave records.', '无法读取请假记录。')}
            </p>
          ) : leaves === undefined ? (
            <p role="status">
              {t('Loading leave records…', '正在读取请假记录…')}
            </p>
          ) : shown.length === 0 ? (
            <p className="pickup-status">
              {t('No matching records.', '暂无符合条件的记录。')}
            </p>
          ) : (
            <ul className="leave-request-list" role="list">
              {shown.map((leave) => {
                const reason = leave.reason.trim();
                return (
                  <li
                    key={leave.id}
                    className="leave-request"
                    data-status="approved"
                  >
                    <LeaveRequestFold
                      request={{ ...leave, status: 'approved' }}
                      studentName={studentName(leave.studentId)}
                    >
                      <p className="pickup-status">
                        {leaveDates(locale, leave, 'full')}
                        {' · '}
                        {reason
                          ? t(`Reason: ${reason}`, `原因：${reason}`)
                          : t('No reason given', '未填写原因')}
                      </p>
                    </LeaveRequestFold>
                  </li>
                );
              })}
            </ul>
          )
        }
      </LeaveRequestSection>
    </section>
  );
}

export function leaveRequestDays(request: {
  startDate: string;
  endDate: string;
}) {
  return daysBetween(request.startDate, request.endDate).length;
}

/**
 * One line per request, "name - days" (owner, 2026-12-25); the dates,
 * reason and actions open underneath.
 */
function LeaveRequestFold({
  request,
  studentName,
  showStatus = false,
  children,
}: {
  request: LeaveRange & { status: LeaveRequest['status'] | 'staff' };
  studentName: string;
  showStatus?: boolean;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const days = leaveRequestDays(request);
  return (
    <details className="leave-request-fold">
      <summary>
        <span className="leave-request-fold-title">
          {studentName}
          {' · '}
          {t(
            `${days} ${days === 1 ? 'day' : 'days'} of leave`,
            `请假 ${days} 天`,
          )}
        </span>
        {request.status === 'staff' ? (
          <span className="leave-request-status">
            {t('Staff entry', '园方登记')}
          </span>
        ) : (
          showStatus && <LeaveRequestStatus status={request.status} />
        )}
        <span className="leave-review-chevron" aria-hidden="true" />
      </summary>
      <div className="leave-request-fold-body">{children}</div>
    </details>
  );
}

function RequestSummary({
  request,
  studentName,
  parentName,
  programs,
  expired = false,
}: {
  /** A pending request whose last day has passed. */
  expired?: boolean;
  request: LeaveRequest;
  studentName: string;
  parentName: string;
  programs: EnrollmentMap | undefined;
}) {
  const { locale, t, clockFormat } = useLocale();
  const submitted =
    request.createdAt === undefined
      ? undefined
      : `${submittedDayFormats[locale].format(request.createdAt)} ${formatClockTime(
          request.createdAt,
          clockFormat,
          { timeZone: schoolTimeZone },
        )} ${schoolZoneAbbreviation(request.createdAt)}`;
  return (
    <>
      <div className="leave-request-head">
        <strong>{studentName}</strong>
        <ProgramBadge programs={programs} studentId={request.studentId} />
        <span className="leave-request-dates">
          {leaveDates(locale, request, 'full')}
        </span>
        <LeaveRequestStatus status={request.status} />
        {expired && (
          <span className="leave-request-expired-tag">
            {t('Overdue', '已过期')}
          </span>
        )}
      </div>
      <p className="pickup-status leave-request-meta">
        {request.reason
          ? t(`Reason: ${request.reason}`, `原因：${request.reason}`)
          : t('No reason given', '未填写原因')}
        {' · '}
        {submitted
          ? t(
              `From ${parentName} · sent ${submitted}`,
              `${parentName} · 提交于 ${submitted}`,
            )
          : t(`From ${parentName}`, `${parentName}`)}
      </p>
    </>
  );
}

function PendingRequest({
  locked,
  today,
  school,
  adminUid,
  request,
  studentName,
  parentName,
  programs,
}: {
  locked: boolean;
  today: string;
  school: DocumentReference;
  adminUid: string;
  request: LeaveRequest;
  studentName: string;
  parentName: string;
  programs: EnrollmentMap | undefined;
}) {
  const { t } = useLocale();
  const id = useId();
  // Left unanswered past its last day (owner, 2026-12-25): it can still be
  // answered; approving records the leave for those days.
  const expired = request.endDate < today;
  const tooOldToApprove = request.startDate < leaveWindow(today).earliest;
  const [reply, setReply] = useState('');
  const [state, setState] = useState<'saving' | 'failed' | 'answered'>();
  const saving = state === 'saving';

  async function decide(decision: 'approved' | 'declined') {
    if (locked) return;
    setState('saving');
    try {
      // The list moves the request to Answered once the server has it.
      await decideLeaveRequest(school, adminUid, request.id, decision, reply);
      setState(undefined);
    } catch (error) {
      setState(
        error instanceof LeaveRequestAnsweredError ? 'answered' : 'failed',
      );
    }
  }

  return (
    <li
      className="leave-request"
      data-status={request.status}
      data-expired={expired}
    >
      <LeaveRequestFold request={request} studentName={studentName}>
        <RequestSummary
          request={request}
          studentName={studentName}
          parentName={parentName}
          programs={programs}
          expired={expired}
        />
        {/* One compact row, so several requests can be answered in a row. */}
        {locked && (
          <p role="status">
            {t(
              'Today’s attendance is locked. Reopen the archive before reviewing this request.',
              '今日出勤已锁定，撤销归档后才能处理此申请。',
            )}
          </p>
        )}
        <div className="leave-request-actions">
          <input
            id={`${id}-reply`}
            value={reply}
            maxLength={maxLeaveReplyLength}
            disabled={locked || saving}
            placeholder={t('Reply (optional)', '回复（选填）')}
            aria-label={t('Reply (optional)', '回复（选填）')}
            onChange={(event) => setReply(event.currentTarget.value)}
          />
          <button
            className="primary-button"
            type="button"
            disabled={locked || saving || tooOldToApprove}
            onClick={() => void decide('approved')}
          >
            {t('Approve', '同意')}
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={locked || saving}
            onClick={() => void decide('declined')}
          >
            {t('Decline', '不同意')}
          </button>
        </div>
        {tooOldToApprove && (
          <p className="pickup-status">
            {t(
              `The start date is more than ${leavePastDays} days ago. Only Decline is available.`,
              `请假开始日已超过 ${leavePastDays} 天，无法补登记，只能选择「不同意」。`,
            )}
          </p>
        )}
        {saving && <p role="status">{t('Saving…', '正在保存…')}</p>}
        {state === 'failed' && (
          <p role="alert">
            {t(
              'Not saved. Check the connection and try again.',
              '未保存，请检查网络后重试。',
            )}
          </p>
        )}
        {state === 'answered' && (
          <p role="alert">
            {t(
              'This request was already answered or withdrawn.',
              '该申请已被处理或已撤回。',
            )}
          </p>
        )}
      </LeaveRequestFold>
    </li>
  );
}

/**
 * Answered requests a year past their last day, deleted by hand. Listed
 * only for the chosen month or student; Delete removes those shown.
 */
function RequestsPastRetention({
  school,
  adminUid,
  expired,
  shown,
  studentName,
  parentName,
  programs,
  onChanged,
}: {
  school: DocumentReference;
  adminUid: string;
  expired: LeaveRequest[] | 'failed' | undefined;
  /** The filtered requests, or undefined while no filter is chosen. */
  shown: LeaveRequest[] | undefined;
  studentName: (studentId: string) => string;
  parentName: (uid: string) => string;
  programs: EnrollmentMap | undefined;
  /** After deleting, so the list is read again. */
  onChanged: () => void;
}) {
  const { t } = useLocale();
  const [status, setStatus] = useState<
    { deleting: number } | { deleted: number } | 'delete-failed'
  >();
  const busy = typeof status === 'object' && 'deleting' in status;

  async function deleteAll(requests: LeaveRequest[]) {
    let deleted = 0;
    try {
      for (const request of requests) {
        setStatus({ deleting: requests.length - deleted });
        await deleteExpiredLeaveRequest(school, adminUid, request.id);
        deleted += 1;
      }
      setStatus({ deleted });
    } catch {
      setStatus('delete-failed');
    }
    onChanged();
  }

  const total = Array.isArray(expired) ? expired.length : 0;
  if (!total && expired !== 'failed' && !status) return null;
  return (
    <div className="leave-request-expired">
      <h3>
        {t(
          `Answered requests kept for a year (${shown ? shown.length : total})`,
          `保留满一年的已处理申请（${shown ? shown.length : total}）`,
        )}
      </h3>
      {total > 0 && (
        <p className="pickup-status">
          {t(
            'Answered requests are kept for a year after their last day, then deleted here by hand.',
            '已处理的申请在最后一天后保留一年，之后在这里手动删除。',
          )}
          {!shown &&
            t(
              ' Choose a month or student to show them.',
              '选择月份或学员后显示。',
            )}
        </p>
      )}
      {expired === 'failed' ? (
        <p role="alert">
          {t(
            'Could not load. Reload to try again.',
            '读取失败，请刷新后重试。',
          )}
        </p>
      ) : expired === undefined ? (
        <p role="status">{t('Loading…', '正在读取…')}</p>
      ) : total === 0 ? (
        <p className="pickup-status">
          {t('No requests to clear.', '暂无可清理的申请。')}
        </p>
      ) : shown && shown.length === 0 ? (
        <p className="pickup-status">
          {t('None for this filter.', '当前筛选下没有可清理的申请。')}
        </p>
      ) : (
        shown && (
          <>
            <ul className="leave-request-list" role="list">
              {shown.map((request) => (
                <li
                  key={request.id}
                  className="leave-request"
                  data-status={request.status}
                >
                  <LeaveRequestFold
                    request={request}
                    studentName={studentName(request.studentId)}
                    showStatus
                  >
                    <RequestSummary
                      request={request}
                      studentName={studentName(request.studentId)}
                      parentName={parentName(request.parentUid)}
                      programs={programs}
                    />
                  </LeaveRequestFold>
                </li>
              ))}
            </ul>
            <AttendanceConfirmationAction
              className="leave-action-button leave-action-danger"
              disabled={busy}
              label={t(
                `Delete ${shown.length} requests kept for a year`,
                `删除这 ${shown.length} 条保留满一年的已处理申请`,
              )}
              question={t(
                `Permanently delete ${shown.length} answered requests kept for a year?`,
                `永久删除 ${shown.length} 条保留满一年的已处理申请？`,
              )}
              instruction={t(
                'This cannot be undone and is recorded in the activity log.',
                '删除后无法恢复，并记入操作记录。',
              )}
              confirmLabel={t('Delete', '删除')}
              onConfirm={() => void deleteAll(shown)}
            >
              {t(`Delete these ${shown.length}`, `删除这 ${shown.length} 条`)}
            </AttendanceConfirmationAction>
          </>
        )
      )}
      {typeof status === 'object' && 'deleting' in status && (
        <p role="status">
          {t(`Deleting… ${status.deleting}`, `正在删除… ${status.deleting}`)}
        </p>
      )}
      {typeof status === 'object' && 'deleted' in status && (
        <p role="status">
          {t(`Deleted ${status.deleted}.`, `已删除 ${status.deleted} 条。`)}
        </p>
      )}
      {status === 'delete-failed' && (
        <p role="alert">
          {t(
            'Some requests were not deleted. Try again.',
            '部分申请未删除，请重试。',
          )}
        </p>
      )}
    </div>
  );
}
