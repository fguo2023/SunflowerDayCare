import type { DocumentReference } from 'firebase/firestore';
import { useEffect, useId, useState } from 'react';
import { StudentPicker } from '../admin/StudentPicker';
import { formatClockTime } from '../../app/clockFormat';
import { useLocale } from '../../app/locale';
import { leaveDates, LeaveRequestStatus } from '../pickup/ParentLeaveRequests';
import { schoolZoneAbbreviation } from '../pickup/SchoolTime';
import { schoolTimeZone } from '../pickup/schoolPickupTime';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';
import { ProgramBadge } from './ProgramBadge';
import { useStudentEnrollments } from './ProgramDayPanel';
import { AdminLeaveActions, useStudentLeaves } from './StudentLeavePanel';
import { leaveRetentionCutoff, type StudentLeave } from './studentLeaves';
import type { EnrollmentMap } from './studentPrograms';
import {
  decideLeaveRequest,
  deleteExpiredLeaveRequest,
  LeaveRequestAnsweredError,
  loadExpiredLeaveRequests,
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

export function pendingLeaveRequestCount(
  requests: readonly LeaveRequest[] | 'failed' | undefined,
) {
  return Array.isArray(requests)
    ? requests.filter(({ status }) => status === 'pending').length
    : 0;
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
  /** Current students, for the student filter. */
  students: readonly { id: string; name: string }[];
  studentName: (studentId: string) => string;
  parentName: (uid: string) => string;
}) {
  const { t } = useLocale();
  const id = useId();
  const enrollments = useStudentEnrollments(school);
  const programs = enrollments instanceof Map ? enrollments : undefined;
  const [month, setMonth] = useState('');
  const [studentId, setStudentId] = useState('');
  const [choosing, setChoosing] = useState(false);
  // The leave each approved request recorded, so it can be changed here.
  const leaves = useStudentLeaves(school, leaveRetentionCutoff(today));
  const leaveById = new Map(
    (Array.isArray(leaves) ? leaves : []).map((leave) => [leave.id, leave]),
  );
  const [deleted, setDeleted] = useState(false);
  // Requests a year past their last day, read once from the server; they
  // are listed, like answered ones, only once a filter is chosen.
  const [expired, setExpired] = useState<LeaveRequest[] | 'failed'>();
  const [expiredRead, setExpiredRead] = useState(0);
  useEffect(() => {
    let current = true;
    loadExpiredLeaveRequests(school, today).then(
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
  // Requests are kept for the term; one set of filters narrows all three
  // lists. Waiting requests always show; answered and expired ones only
  // once a month or student is chosen, so the page stays short on a phone.
  const expiredList = Array.isArray(expired) ? expired : [];
  const all = [...requests, ...expiredList];
  const months = [...new Set(all.flatMap(requestMonths))].sort().reverse();
  const filtered = month !== '' || studentId !== '';
  const shown = filterLeaveRequests(requests, month, studentId);
  const pending = shown.filter(({ status }) => status === 'pending');
  const answered = shown.filter(({ status }) => status !== 'pending');
  const allAnswered = requests.filter(({ status }) => status !== 'pending');
  const shownExpired = filterLeaveRequests(expiredList, month, studentId);
  const requested = new Set(all.map((request) => request.studentId));
  const pickable = students.filter(({ id }) => requested.has(id));
  return (
    <section
      className="panel admin-leave-requests"
      aria-labelledby={`${id}-heading`}
    >
      <h2 id={`${id}-heading`}>{t('Leave requests', '请假消息')}</h2>
      <p className="pickup-status">
        {t(
          'Check each request with the family. Approving records the leave; the parent sees the answer and any reply.',
          '与家长核对后审批。同意后自动登记请假；家长端会看到审批结果和回复。',
        )}
      </p>
      <div className="leave-request-filters">
        <label className="family-field">
          {t('Month', '月份')}
          <select
            value={month}
            onChange={(event) => setMonth(event.currentTarget.value)}
          >
            <option value="">{t('All months', '全部月份')}</option>
            {months.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <div className="leave-request-student-filter">
          <span>{t('Student', '学员')}</span>
          <button
            className="secondary-button"
            type="button"
            aria-expanded={choosing}
            onClick={() => setChoosing(!choosing)}
          >
            {studentId ? (
              <>
                {studentName(studentId)}
                <ProgramBadge programs={programs} studentId={studentId} />
              </>
            ) : (
              t('All students', '全部学员')
            )}
          </button>
          {filtered && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setMonth('');
                setStudentId('');
                setChoosing(false);
              }}
            >
              {t('Clear', '清除')}
            </button>
          )}
        </div>
      </div>
      {choosing && (
        <StudentPicker
          students={pickable}
          programs={programs}
          emptyLabel={t('No requests yet.', '暂无请假申请。')}
          onChange={(chosen) => {
            setStudentId(chosen);
            setChoosing(false);
          }}
        />
      )}
      <h3>{t(`Waiting (${pending.length})`, `待审批（${pending.length}）`)}</h3>
      {/* Said once, not on every overdue card. */}
      {pending.some(({ endDate }) => endDate < today) && (
        <p className="pickup-status leave-request-expired-note">
          {t(
            'Overdue: the days have passed. Approve to record the leave, or decline to count them as absences.',
            '「已过期」：请假日期已过。同意会补登记请假，不同意按缺席统计。',
          )}
        </p>
      )}
      {pending.length === 0 ? (
        <p className="pickup-status">
          {t('No requests waiting.', '暂无待审批的请假申请。')}
        </p>
      ) : (
        <ul className="leave-request-list" role="list">
          {pending.map((request) => (
            <PendingRequest
              key={request.id}
              today={today}
              school={school}
              adminUid={adminUid}
              request={request}
              studentName={studentName(request.studentId)}
              parentName={parentName(request.parentUid)}
              programs={programs}
            />
          ))}
        </ul>
      )}
      <h3>
        {filtered
          ? t(`Answered (${answered.length})`, `已处理（${answered.length}）`)
          : t(
              `Answered (${allAnswered.length})`,
              `已处理（${allAnswered.length}）`,
            )}
      </h3>
      {!filtered && allAnswered.length > 0 ? (
        <p className="pickup-status">
          {t(
            'Choose a month or student to show them.',
            '选择月份或学员后显示。',
          )}
        </p>
      ) : answered.length === 0 ? (
        <p className="pickup-status">
          {t('No answered requests.', '暂无已处理的申请。')}
        </p>
      ) : (
        <ul className="leave-request-list" role="list">
          {answered.map((request) => {
            const recorded =
              request.leaveId === undefined
                ? undefined
                : leaveById.get(request.leaveId);
            return (
              <li
                key={request.id}
                className="leave-request"
                data-status={request.status}
              >
                <RequestSummary
                  request={request}
                  studentName={studentName(request.studentId)}
                  parentName={parentName(request.parentUid)}
                  programs={programs}
                />
                {request.reply && (
                  <p className="leave-request-reply">
                    {t(`Reply: ${request.reply}`, `回复：${request.reply}`)}
                  </p>
                )}
                {recorded && (
                  <RecordedLeave
                    school={school}
                    adminUid={adminUid}
                    leave={recorded}
                    request={request}
                    studentName={studentName(request.studentId)}
                    onDeleted={() => setDeleted(true)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {deleted && (
        <p role="status">
          {t(
            'Leave deleted, with the parent’s request.',
            '请假已删除，家长端的请假消息也已删除。',
          )}
        </p>
      )}
      <ExpiredLeaveRequests
        school={school}
        adminUid={adminUid}
        expired={expired}
        shown={filtered ? shownExpired : undefined}
        studentName={studentName}
        parentName={parentName}
        programs={programs}
        onChanged={() => setExpiredRead((value) => value + 1)}
      />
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
  school,
  adminUid,
  leave,
  request,
  studentName,
  onDeleted,
}: {
  school: DocumentReference;
  adminUid: string;
  leave: StudentLeave;
  request: LeaveRequest;
  studentName: string;
  onDeleted: () => void;
}) {
  const { locale, t } = useLocale();
  const reason = leave.reason.trim();
  // Shown only once it differs from the request, to keep the row short.
  const changed =
    leave.startDate !== request.startDate ||
    leave.endDate !== request.endDate ||
    reason !== request.reason.trim();
  return (
    <div className="leave-request-recorded">
      {changed && (
        <p className="pickup-status">
          {t('Now recorded: ', '现登记为：')}
          {leaveDates(locale, leave)}
          {' · '}
          {reason
            ? t(`Reason: ${reason}`, `原因：${reason}`)
            : t('No reason given', '未填写原因')}
        </p>
      )}
      <AdminLeaveActions
        school={school}
        actorUid={adminUid}
        leave={leave}
        studentName={studentName}
        onDeleted={onDeleted}
      />
    </div>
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
          {leaveDates(locale, request)}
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
  today,
  school,
  adminUid,
  request,
  studentName,
  parentName,
  programs,
}: {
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
  const [reply, setReply] = useState('');
  const [state, setState] = useState<'saving' | 'failed' | 'answered'>();
  const saving = state === 'saving';

  async function decide(decision: 'approved' | 'declined') {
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
      <RequestSummary
        request={request}
        studentName={studentName}
        parentName={parentName}
        programs={programs}
        expired={expired}
      />
      {/* One compact row, so several requests can be answered in a row. */}
      <div className="leave-request-actions">
        <input
          id={`${id}-reply`}
          value={reply}
          maxLength={maxLeaveReplyLength}
          disabled={saving}
          placeholder={t('Reply (optional)', '回复（选填）')}
          aria-label={t('Reply (optional)', '回复（选填）')}
          onChange={(event) => setReply(event.currentTarget.value)}
        />
        <button
          className="primary-button"
          type="button"
          disabled={saving}
          onClick={() => void decide('approved')}
        >
          {t('Approve', '同意')}
        </button>
        <button
          className="secondary-button"
          type="button"
          disabled={saving}
          onClick={() => void decide('declined')}
        >
          {t('Decline', '不同意')}
        </button>
      </div>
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
    </li>
  );
}

/**
 * Answered requests a year past their last day, deleted by hand. Listed
 * only for the chosen month or student; Delete removes those shown.
 */
function ExpiredLeaveRequests({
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
  return (
    <div className="leave-request-expired">
      <h3>
        {t(
          `Expired requests (${shown ? shown.length : total})`,
          `到期请假申请（${shown ? shown.length : total}）`,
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
          {t('No expired requests.', '没有到期的申请。')}
        </p>
      ) : shown && shown.length === 0 ? (
        <p className="pickup-status">
          {t('None for this filter.', '当前筛选下没有到期申请。')}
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
                  <RequestSummary
                    request={request}
                    studentName={studentName(request.studentId)}
                    parentName={parentName(request.parentUid)}
                    programs={programs}
                  />
                </li>
              ))}
            </ul>
            <AttendanceConfirmationAction
              className="leave-action-button leave-action-danger"
              disabled={busy}
              label={t(
                `Delete these ${shown.length} expired requests`,
                `删除这 ${shown.length} 条到期申请`,
              )}
              question={t(
                `Delete ${shown.length} expired leave requests for good?`,
                `永久删除 ${shown.length} 条到期请假申请？`,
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
