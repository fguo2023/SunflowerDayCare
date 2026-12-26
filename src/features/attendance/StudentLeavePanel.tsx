import { useEffect, useId, useState } from 'react';
import type { DocumentReference } from 'firebase/firestore';
import { useLocale } from '../../app/locale';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';
import { EarlyReturnAction } from './EarlyReturnAction';
import { useSchoolDay } from './useSchoolDay';
import {
  cancelStudentLeave,
  createStudentLeave,
  deleteExpiredLeave,
  deleteLeave,
  leaveRetentionCutoff,
  loadExpiredLeaves,
  type LeaveRange,
  leaveProblem,
  leaveWindow,
  maxLeaveReasonLength,
  onLeaveDay,
  returnFromLeave,
  updateLeaveDates,
  updateLeaveReason,
  watchStudentLeaves,
  type StudentLeave,
} from './studentLeaves';

/** Staff only. The admin review list also needs the previous 29 days. */
export function useStudentLeaves(school: DocumentReference, since?: string) {
  const today = useSchoolDay();
  const from = since ?? today;
  const [leaves, setLeaves] = useState<StudentLeave[] | 'failed'>();
  useEffect(() => {
    setLeaves(undefined);
    return watchStudentLeaves(school, from, setLeaves, () =>
      setLeaves('failed'),
    );
  }, [school, from]);
  return leaves;
}

function formatRange(leave: { startDate: string; endDate: string }) {
  return leave.startDate === leave.endDate
    ? leave.startDate
    : `${leave.startDate} – ${leave.endDate}`;
}

/**
 * Records leave for one student over one or more days. The reason is
 * optional and only staff can read it; the display shows "on leave" only.
 */
export function StudentLeavePanel({
  school,
  actorUid,
  students,
  studentId,
  leaves,
  onClose,
  admin = false,
}: {
  school: DocumentReference;
  actorUid: string;
  /** Current students to choose from when no student is fixed. */
  students: { id: string; name: string }[];
  /** When set, the leave is for this student and no selector is shown. */
  studentId?: string;
  leaves: StudentLeave[] | 'failed' | undefined;
  /** When set, a Back button leaves the panel. */
  onClose?: () => void;
  /**
   * The administrator (owner's request, 2026-12-25): past leave is listed
   * too, any reason can be corrected, and Delete also removes the parent's
   * approved request. `leaves` should then reach back a year.
   */
  admin?: boolean;
}) {
  const { t } = useLocale();
  const id = useId();
  const today = useSchoolDay();
  const { earliest, latest } = leaveWindow(today);
  const [chosen, setChosen] = useState('');
  const selected = studentId ?? chosen;
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<
    'saving' | 'saved' | 'failed' | 'cancelled' | 'cancel-failed' | 'deleted'
  >();
  const problem = leaveProblem({ startDate, endDate, reason }, today);
  const nameOf = (studentId: string) =>
    students.find((student) => student.id === studentId)?.name ??
    t('Former student', '已不在名册的学员');
  const shown =
    leaves instanceof Array
      ? leaves.filter(
          (leave) =>
            leave.endDate >= today &&
            (!selected || leave.studentId === selected),
        )
      : [];
  // Newest first: the administrator usually corrects recent leave.
  const past =
    admin && leaves instanceof Array
      ? leaves
          .filter(
            (leave) =>
              leave.endDate < today &&
              (!selected || leave.studentId === selected),
          )
          .reverse()
      : [];
  const durationDays =
    !problem && (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1;

  async function save() {
    if (!selected || problem || status === 'saving') return;
    setStatus('saving');
    try {
      await createStudentLeave(school, actorUid, {
        studentId: selected,
        startDate,
        endDate,
        reason,
      });
      setReason('');
      setStatus('saved');
    } catch {
      setStatus('failed');
    }
  }

  async function cancel(leaveId: string) {
    try {
      await cancelStudentLeave(school, leaveId);
      setStatus('cancelled');
    } catch {
      setStatus('cancel-failed');
    }
  }

  function adminActions(leave: StudentLeave) {
    return (
      <AdminLeaveActions
        school={school}
        actorUid={actorUid}
        leave={leave}
        studentName={nameOf(leave.studentId)}
        onDeleted={() => setStatus('deleted')}
      />
    );
  }

  return (
    <div className="student-leave-panel">
      <form
        className="family-form student-leave-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {!studentId && (
          <label className="family-field">
            {t('Student', '学员')}
            <select
              value={chosen}
              required
              onChange={(event) => {
                setChosen(event.currentTarget.value);
                setStatus(undefined);
              }}
            >
              <option value="">{t('Choose a student', '选择学员')}</option>
              {students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="pickup-status">
          {t(
            'Choose Early return to set the first day back. Leave continues through the previous day. Check in on arrival. Only inactive students need Restore.',
            '点击「提前返园」可预设返园日期，请假保留至返园前一天。到园后再签到。只有停用学员才需要「恢复」。',
          )}
        </p>
        <div className="student-leave-dates">
          <label className="family-field">
            {t('From', '开始日期')}
            <input
              type="date"
              required
              value={startDate}
              min={earliest}
              max={latest}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setStartDate(value);
                if (endDate < value) setEndDate(value);
              }}
            />
          </label>
          <label className="family-field">
            {t('To', '结束日期')}
            <input
              type="date"
              required
              value={endDate}
              min={startDate || earliest}
              max={latest}
              onChange={(event) => setEndDate(event.currentTarget.value)}
            />
          </label>
        </div>
        <p className="pickup-status">
          {durationDays
            ? t(
                `Leave from the first to the last day: ${durationDays} calendar days.`,
                `从开始日期到结束日期请假，共 ${durationDays} 天。`,
              )
            : t(
                'Choose the first and last day of leave.',
                '选择请假的开始和结束日期。',
              )}
        </p>
        <label className="family-field">
          {t('Reason (optional)', '请假原因（选填）')}
          <textarea
            rows={2}
            value={reason}
            maxLength={maxLeaveReasonLength}
            aria-describedby={`${id}-reason`}
            onChange={(event) => setReason(event.currentTarget.value)}
          />
        </label>
        <p className="pickup-status" id={`${id}-reason`}>
          {t(
            'Only staff can read the reason. The TV shows “On leave” without it. Students on leave are not counted as absent.',
            '原因仅工作人员可见，显示屏只显示「请假」。请假的学员不计为缺席。',
          )}
        </p>
        {problem === 'order' && (
          <p role="alert">
            {t(
              'The end date must be on or after the start date.',
              '结束日期不能早于开始日期。',
            )}
          </p>
        )}
        {problem === 'range' && (
          <p role="alert">
            {t(
              'Leave can start up to 60 days back and end within a year.',
              '请假最早可从 60 天前开始，最晚在一年内结束。',
            )}
          </p>
        )}
        <div className="board-links">
          <button
            className="primary-button"
            type="submit"
            disabled={!selected || problem !== undefined || status === 'saving'}
          >
            {status === 'saving'
              ? t('Saving…', '正在保存…')
              : t('Save leave', '保存请假')}
          </button>
          {onClose && (
            <button
              className="secondary-button"
              type="button"
              disabled={status === 'saving'}
              onClick={onClose}
            >
              {t('Back', '返回')}
            </button>
          )}
        </div>
        {status === 'saved' && (
          <p role="status">{t('Leave saved.', '请假已保存。')}</p>
        )}
        {status === 'failed' && (
          <p role="alert">
            {t(
              'Could not save the leave. Check the connection and try again.',
              '无法保存请假，请检查网络后重试。',
            )}
          </p>
        )}
        {status === 'cancelled' && (
          <p role="status">{t('Leave cancelled.', '请假已取消。')}</p>
        )}
        {status === 'cancel-failed' && (
          <p role="alert">
            {t(
              'Could not cancel the leave. Please try again.',
              '无法取消请假，请重试。',
            )}
          </p>
        )}
        {status === 'deleted' && (
          <p role="status">{t('Leave deleted.', '请假已删除。')}</p>
        )}
      </form>
      <section aria-labelledby={`${id}-list`} className="student-leave-list">
        <h4 id={`${id}-list`}>
          {t('Current and upcoming leave', '当前及之后的请假')}
        </h4>
        {leaves === 'failed' ? (
          <p role="alert">
            {t('Could not read leave records.', '无法读取请假记录。')}
          </p>
        ) : leaves === undefined ? (
          <p role="status">{t('Loading…', '正在读取…')}</p>
        ) : shown.length === 0 ? (
          <p className="pickup-status">{t('None', '暂无')}</p>
        ) : (
          <ul>
            {shown.map((leave) => (
              <li key={leave.id} data-today={onLeaveDay(leave, today)}>
                <div>
                  {!selected && <strong>{nameOf(leave.studentId)}</strong>}
                  <span>{formatRange(leave)}</span>
                  {leave.reason && (
                    <span className="student-leave-reason">{leave.reason}</span>
                  )}
                </div>
                <span className="leave-actions">
                  {students.some(({ id }) => id === leave.studentId) && (
                    <EarlyReturnAction
                      className="leave-action-button"
                      name={nameOf(leave.studentId)}
                      leave={leave}
                      today={today}
                      onReturn={(returnDay) =>
                        returnFromLeave(
                          school,
                          leave.studentId,
                          shown,
                          today,
                          returnDay,
                        )
                      }
                    />
                  )}
                  {admin ? (
                    adminActions(leave)
                  ) : (
                    <AttendanceConfirmationAction
                      className="leave-action-button leave-action-danger"
                      label={t(
                        `Cancel leave ${formatRange(leave)} for ${nameOf(leave.studentId)}`,
                        `取消 ${nameOf(leave.studentId)} ${formatRange(leave)} 的请假`,
                      )}
                      question={t(
                        'Cancel this entire leave?',
                        '取消整次请假？',
                      )}
                      instruction={
                        leave.startDate < today
                          ? t(
                              'This removes past days too. For an early return, use Early return to keep them.',
                              '取消会一并移除过去的请假日期。提前返园请改选「提前返园」，保留之前的假期。',
                            )
                          : undefined
                      }
                      confirmLabel={t('Cancel leave', '取消请假')}
                      onConfirm={() => void cancel(leave.id)}
                    >
                      {t('Cancel leave', '取消请假')}
                    </AttendanceConfirmationAction>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {admin && (
        <section
          aria-labelledby={`${id}-past`}
          className="student-leave-list student-leave-past"
        >
          <h4 id={`${id}-past`}>{t('Past leave', '过去的请假')}</h4>
          {leaves instanceof Array &&
            (past.length === 0 ? (
              <p className="pickup-status">{t('None', '暂无')}</p>
            ) : (
              <ul>
                {past.map((leave) => (
                  <li key={leave.id}>
                    <div>
                      {!selected && <strong>{nameOf(leave.studentId)}</strong>}
                      <span>{formatRange(leave)}</span>
                      {leave.reason && (
                        <span className="student-leave-reason">
                          {leave.reason}
                        </span>
                      )}
                    </div>
                    {adminActions(leave)}
                  </li>
                ))}
              </ul>
            ))}
        </section>
      )}
    </div>
  );
}

/**
 * The administrator's actions on one leave, wherever it is shown (owner,
 * 2026-12-25): correct the reason, or delete the leave with its approved
 * parent request. Deleting asks first and is recorded in the activity log.
 */
export function AdminLeaveActions({
  school,
  actorUid,
  leave,
  studentName,
  editReason = true,
  editDates = false,
  onDeleted,
}: {
  school: DocumentReference;
  actorUid: string;
  leave: StudentLeave;
  studentName: string;
  /** False where the reason already has its own Edit button. */
  editReason?: boolean;
  /** The administrator may change an approved leave's dates (owner, 2026-12-25). */
  editDates?: boolean;
  /** After the server deleted it; the leave then leaves the list. */
  onDeleted?: () => void;
}) {
  const { t } = useLocale();
  const [failed, setFailed] = useState(false);
  async function remove() {
    setFailed(false);
    try {
      await deleteLeave(school, actorUid, leave.id);
      onDeleted?.();
    } catch {
      setFailed(true);
    }
  }
  return (
    <span className="admin-leave-actions">
      {editDates && (
        <LeaveDatesEdit
          leave={leave}
          onSave={(startDate, endDate) =>
            updateLeaveDates(school, actorUid, leave.id, startDate, endDate)
          }
        />
      )}
      {editReason && (
        <LeaveReasonEdit
          reason={leave.reason}
          onSave={(reason) => updateLeaveReason(school, leave.id, reason)}
        />
      )}
      <AttendanceConfirmationAction
        className="leave-action-button leave-action-danger"
        label={t(
          `Delete leave ${formatRange(leave)} for ${studentName}`,
          `删除 ${studentName} ${formatRange(leave)} 的请假`,
        )}
        question={t('Delete this leave?', '删除这次请假？')}
        instruction={t(
          'Its days count as absences again where the child did not come, and the parent’s leave request for it is deleted too. This is recorded in the activity log.',
          '删除后，孩子没来的日子重新算作缺席，家长端对应的请假消息也会一并删除，并记入操作记录。',
        )}
        confirmLabel={t('Delete leave', '删除请假')}
        onConfirm={() => void remove()}
      >
        {t('Delete', '删除')}
      </AttendanceConfirmationAction>
      {failed && (
        <span role="alert">
          {t(
            'Could not delete the leave. Please try again.',
            '无法删除请假，请重试。',
          )}
        </span>
      )}
    </span>
  );
}

/**
 * The administrator changes a leave's first and last day in place, within
 * the window new leave may use. Saved only once the server confirms.
 */
function LeaveDatesEdit({
  leave,
  onSave,
}: {
  leave: StudentLeave;
  onSave: (startDate: string, endDate: string) => Promise<void>;
}) {
  const { t } = useLocale();
  const today = useSchoolDay();
  const { earliest, latest } = leaveWindow(today);
  const [draft, setDraft] = useState<{ startDate: string; endDate: string }>();
  const [state, setState] = useState<'saving' | 'failed' | 'invalid'>();
  if (draft === undefined)
    return (
      <button
        className="leave-action-button"
        type="button"
        onClick={() => {
          setDraft({ startDate: leave.startDate, endDate: leave.endDate });
          setState(undefined);
        }}
      >
        {t('Edit dates', '修改日期')}
      </button>
    );
  return (
    <form
      className="leave-dates-edit"
      onSubmit={async (event) => {
        event.preventDefault();
        if (
          !draft.startDate ||
          !draft.endDate ||
          draft.startDate > draft.endDate ||
          draft.startDate < earliest ||
          draft.endDate > latest
        ) {
          setState('invalid');
          return;
        }
        setState('saving');
        try {
          await onSave(draft.startDate, draft.endDate);
          setDraft(undefined);
          setState(undefined);
        } catch {
          setState('failed');
        }
      }}
    >
      <div className="leave-dates-edit-fields">
        <label>
          {t('From', '开始日期')}
          <input
            type="date"
            required
            value={draft.startDate}
            min={earliest}
            max={latest}
            disabled={state === 'saving'}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setDraft({
                startDate: value,
                endDate: draft.endDate < value ? value : draft.endDate,
              });
              setState(undefined);
            }}
          />
        </label>
        <label>
          {t('To', '结束日期')}
          <input
            type="date"
            required
            value={draft.endDate}
            min={draft.startDate || earliest}
            max={latest}
            disabled={state === 'saving'}
            onChange={(event) => {
              setDraft({ ...draft, endDate: event.currentTarget.value });
              setState(undefined);
            }}
          />
        </label>
      </div>
      <div className="leave-dates-edit-actions">
        <button
          className="primary-button"
          type="submit"
          disabled={state === 'saving'}
        >
          {t('Save', '保存')}
        </button>
        <button
          className="secondary-button"
          type="button"
          disabled={state === 'saving'}
          onClick={() => setDraft(undefined)}
        >
          {t('Cancel', '取消')}
        </button>
      </div>
      <p className="pickup-status">
        {t(
          'Attendance and the display follow the new dates; days no longer on leave count as absences if the child did not come. The parent’s request keeps the dates asked for. This is recorded in the activity log.',
          '保存后出勤和显示屏按新日期计算，不再请假的日子如孩子没来按缺席统计。家长的申请仍显示原申请日期。此操作记入操作记录。',
        )}
      </p>
      {state === 'invalid' && (
        <p role="alert">
          {t(
            `Choose a start on or before the end, between ${earliest} and ${latest}.`,
            `请选择 ${earliest} 至 ${latest} 之间的日期，开始日期不能晚于结束日期。`,
          )}
        </p>
      )}
      {state === 'failed' && (
        <p role="alert">{t('Not saved. Try again.', '未保存，请重试。')}</p>
      )}
    </form>
  );
}

/** The administrator corrects a leave's reason in place. */
function LeaveReasonEdit({
  reason,
  onSave,
}: {
  reason: string;
  onSave: (reason: string) => Promise<void>;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState<string>();
  const [state, setState] = useState<'saving' | 'failed'>();
  if (draft === undefined)
    return (
      <button
        className="leave-action-button"
        type="button"
        onClick={() => {
          setDraft(reason);
          setState(undefined);
        }}
      >
        {t('Edit reason', '修改原因')}
      </button>
    );
  return (
    <form
      className="leave-reason-edit"
      onSubmit={async (event) => {
        event.preventDefault();
        setState('saving');
        try {
          await onSave(draft);
          setDraft(undefined);
          setState(undefined);
        } catch {
          setState('failed');
        }
      }}
    >
      <input
        value={draft}
        maxLength={maxLeaveReasonLength}
        aria-label={t('Reason', '请假原因')}
        disabled={state === 'saving'}
        onChange={(event) => setDraft(event.currentTarget.value)}
      />
      <button
        className="primary-button"
        type="submit"
        disabled={state === 'saving'}
      >
        {t('Save', '保存')}
      </button>
      <button
        className="secondary-button"
        type="button"
        disabled={state === 'saving'}
        onClick={() => setDraft(undefined)}
      >
        {t('Cancel', '取消')}
      </button>
      {state === 'failed' && (
        <p role="alert">{t('Not saved. Try again.', '未保存，请重试。')}</p>
      )}
    </form>
  );
}

/**
 * Administrator only: leave records kept for a year after their last day may
 * now be deleted. Nothing is deleted on its own; the administrator confirms.
 */
export function ExpiredLeavesPanel({
  school,
  actorUid,
}: {
  school: DocumentReference;
  actorUid: string;
}) {
  const { t } = useLocale();
  const id = useId();
  const today = schoolDayAt(Date.now());
  const [expired, setExpired] = useState<LeaveRange[] | 'failed'>();
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<
    { deleting: number } | { deleted: number } | { failedAfter: number }
  >();
  useEffect(() => {
    let current = true;
    loadExpiredLeaves(school, today).then(
      (list) => current && setExpired(list),
      () => current && setExpired('failed'),
    );
    return () => {
      current = false;
    };
  }, [school, today, attempt]);
  const busy = status !== undefined && 'deleting' in status;

  async function deleteAll(list: LeaveRange[]) {
    let done = 0;
    setStatus({ deleting: 0 });
    try {
      for (const leave of list) {
        await deleteExpiredLeave(school, actorUid, leave.id);
        done += 1;
        setStatus({ deleting: done });
      }
      setStatus({ deleted: done });
    } catch {
      setStatus({ failedAfter: done });
    }
    setAttempt((value) => value + 1);
  }

  return (
    <section
      className="student-leave-expired"
      aria-labelledby={`${id}-expired`}
    >
      <h4 id={`${id}-expired`}>{t('Expired leave records', '到期请假记录')}</h4>
      <p className="pickup-status">
        {t(
          `Leave is kept for a year after its last day. Records that ended on or before ${leaveRetentionCutoff(today)} can be deleted; deletion cannot be undone and is recorded in the activity log.`,
          `请假记录自结束日起保留一年。${leaveRetentionCutoff(today)} 及以前结束的记录可以删除；删除后无法恢复，并记入操作记录。`,
        )}
      </p>
      {expired === 'failed' ? (
        <p role="alert">
          {t('Could not read leave records.', '无法读取请假记录。')}
        </p>
      ) : expired === undefined ? (
        <p role="status">{t('Loading…', '正在读取…')}</p>
      ) : expired.length === 0 ? (
        <p className="pickup-status">
          {t('No expired leave records.', '暂无到期请假记录。')}
        </p>
      ) : (
        <AttendanceConfirmationAction
          className="secondary-button"
          disabled={busy}
          label={t(
            `Delete ${expired.length} expired leave records`,
            `删除 ${expired.length} 条到期请假记录`,
          )}
          question={t(
            `Delete ${expired.length} expired leave records for good?`,
            `永久删除 ${expired.length} 条到期请假记录？`,
          )}
          confirmLabel={t('Delete', '删除')}
          onConfirm={() => void deleteAll(expired)}
        >
          {t(
            `Delete ${expired.length} expired leave records`,
            `删除 ${expired.length} 条到期请假记录`,
          )}
        </AttendanceConfirmationAction>
      )}
      {status && 'deleting' in status && (
        <p role="status">
          {t(`Deleting… ${status.deleting}`, `正在删除… ${status.deleting}`)}
        </p>
      )}
      {status && 'deleted' in status && (
        <p role="status">
          {t(
            `Deleted ${status.deleted} leave records.`,
            `已删除 ${status.deleted} 条请假记录。`,
          )}
        </p>
      )}
      {status && 'failedAfter' in status && (
        <p role="alert">
          {t(
            `Stopped after ${status.failedAfter} records. Check the connection and try again.`,
            `删除了 ${status.failedAfter} 条后中断，请检查网络后重试。`,
          )}
        </p>
      )}
    </section>
  );
}
