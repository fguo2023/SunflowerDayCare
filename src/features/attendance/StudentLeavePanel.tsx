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
  leaveRetentionCutoff,
  loadExpiredLeaves,
  type LeaveRange,
  leaveProblem,
  leaveWindow,
  leaveReviewDays,
  maxLeaveReasonLength,
  onLeaveDay,
  returnFromLeave,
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
    'saving' | 'saved' | 'failed' | 'cancelled' | 'cancel-failed'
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
          {durationDays && durationDays >= leaveReviewDays ? (
            <strong role="status">
              {t(
                `${durationDays} calendar days planned. Review enrollment on day 30. Long leave is allowed and does not automatically deactivate the student.`,
                `本次预计请假 ${durationDays} 个自然日。建议第 30 天由管理员复核，可继续请长假，系统不会自动停用。`,
              )}
            </strong>
          ) : (
            t(
              'Sick or personal leave usually lasts 1–7 days. For 8–29 days, confirm the return date. At 30 consecutive calendar days, review enrollment with an administrator.',
              '病假、事假通常为 1–7 天，8–29 天建议确认返园日期。连续满 30 个自然日建议由管理员复核。',
            )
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
                {students.some(({ id }) => id === leave.studentId) && (
                  <EarlyReturnAction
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
                <AttendanceConfirmationAction
                  className="secondary-button"
                  label={t(
                    `Cancel leave ${formatRange(leave)} for ${nameOf(leave.studentId)}`,
                    `取消 ${nameOf(leave.studentId)} ${formatRange(leave)} 的请假`,
                  )}
                  question={t('Cancel this entire leave?', '取消整次请假？')}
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
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/**
 * Administrator only: leave records kept for a year after their last day may
 * now be deleted. Nothing is deleted on its own; the administrator confirms.
 */
export function ExpiredLeavesPanel({
  school,
  actorUid,
  students,
}: {
  school: DocumentReference;
  actorUid: string;
  students: readonly { id: string; name: string }[];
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
  const nameOf = (studentId: string) =>
    students.find((student) => student.id === studentId)?.name;
  const busy = status !== undefined && 'deleting' in status;

  async function deleteAll(list: LeaveRange[]) {
    let done = 0;
    setStatus({ deleting: 0 });
    try {
      for (const leave of list) {
        await deleteExpiredLeave(
          school,
          actorUid,
          leave.id,
          nameOf(leave.studentId),
        );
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
