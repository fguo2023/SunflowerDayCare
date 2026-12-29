import { useEffect, useId, useState } from 'react';
import type { DocumentReference } from 'firebase/firestore';
import { useLocale } from '../../app/locale';
import { useAttendanceLock } from './useAttendanceLock';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';
import { useSchoolDay } from './useSchoolDay';
import {
  createStudentLeave,
  deleteExpiredLeave,
  deleteLeave,
  leaveRetentionCutoff,
  loadExpiredLeaves,
  type LeaveRange,
  leaveProblem,
  leaveWindow,
  maxLeaveReasonLength,
  updateLeaveDates,
  updateLeaveReason,
  watchStudentLeaves,
  type StudentLeave,
} from './studentLeaves';

/** Staff only. The admin review list also needs the previous year. */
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
  studentId,
  studentName,
  onClose,
  onSaving,
  onSaved,
}: {
  school: DocumentReference;
  actorUid: string;
  studentId: string;
  studentName: string | undefined;
  onClose: () => void;
  onSaving: (saving: boolean) => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const today = useSchoolDay();
  const dayLock = useAttendanceLock(school, today);
  const { earliest, latest } = leaveWindow(today);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<'saving' | 'failed'>();
  const touchesToday = dayLock && startDate <= today && endDate >= today;
  const problem = leaveProblem({ startDate, endDate, reason }, today);
  const durationDays =
    !problem && (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1;

  async function save() {
    if (touchesToday || problem || status === 'saving') return;
    onSaving(true);
    setStatus('saving');
    try {
      await createStudentLeave(school, actorUid, {
        studentId,
        startDate,
        endDate,
        reason,
      });
      onSaved();
    } catch {
      setStatus('failed');
    } finally {
      onSaving(false);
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
        {touchesToday && (
          <p role="status">
            {t(
              'Today is locked. Choose a range that excludes today.',
              '今日已锁定，请选择不含今天的日期。',
            )}
          </p>
        )}
        <strong className="student-leave-name">{studentName}</strong>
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
        <details className="pickup-status" id={`${id}-reason`}>
          <summary>{t('Who can see this?', '谁能看到请假原因？')}</summary>
          {t(
            'Only staff can read the reason. The TV shows “On leave” without it. Students on leave are not counted as absent.',
            '原因仅工作人员可见，显示屏只显示「请假」。请假的学员不计为缺席。',
          )}
        </details>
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
            disabled={
              Boolean(touchesToday) ||
              problem !== undefined ||
              status === 'saving'
            }
          >
            {status === 'saving'
              ? t('Saving…', '正在保存…')
              : t('Save leave', '保存请假')}
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={status === 'saving'}
            onClick={onClose}
          >
            {t('Back', '返回')}
          </button>
        </div>
        {status === 'failed' && (
          <p role="alert">
            {t(
              'Could not save the leave. Check the connection and try again.',
              '无法保存请假，请检查网络后重试。',
            )}
          </p>
        )}
      </form>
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
  attendanceLocked = false,
  editReason = true,
  editDates = false,
  onDeleted,
}: {
  school: DocumentReference;
  actorUid: string;
  leave: StudentLeave;
  studentName: string;
  /** False where the reason already has its own Edit button. */
  attendanceLocked?: boolean;
  editReason?: boolean;
  /** The administrator may change an approved leave's dates (owner, 2026-12-25). */
  editDates?: boolean;
  /** After the server deleted it; the leave then leaves the list. */
  onDeleted?: () => void;
}) {
  const { t } = useLocale();
  const [failed, setFailed] = useState(false);
  const today = useSchoolDay();
  if (attendanceLocked && leave.startDate <= today && leave.endDate >= today)
    return <span>{t('Today’s leave is locked.', '今日请假已锁定。')}</span>;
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
          attendanceLocked={attendanceLocked}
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
  attendanceLocked,
  leave,
  onSave,
}: {
  leave: StudentLeave;
  attendanceLocked: boolean;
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
          (attendanceLocked &&
            draft.startDate <= today &&
            draft.endDate >= today) ||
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
      {attendanceLocked &&
        draft.startDate <= today &&
        draft.endDate >= today && (
          <p role="status">
            {t(
              'Today is locked. Choose dates excluding today.',
              '今日已锁定，请选择不含今天的日期。',
            )}
          </p>
        )}
      <div className="leave-dates-edit-actions">
        <button
          className="primary-button"
          type="submit"
          disabled={
            state === 'saving' ||
            (attendanceLocked &&
              draft.startDate <= today &&
              draft.endDate >= today)
          }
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
