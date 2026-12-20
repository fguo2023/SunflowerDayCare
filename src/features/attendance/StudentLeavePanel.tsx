import { useEffect, useId, useState } from 'react';
import type { DocumentReference } from 'firebase/firestore';
import { useLocale } from '../../app/locale';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';
import {
  cancelStudentLeave,
  createStudentLeave,
  leaveProblem,
  leaveWindow,
  maxLeaveReasonLength,
  onLeaveDay,
  watchStudentLeaves,
  type StudentLeave,
} from './studentLeaves';

/** Staff only: leave that has not ended before today, with reasons. */
export function useStudentLeaves(school: DocumentReference) {
  const today = schoolDayAt(Date.now());
  const [leaves, setLeaves] = useState<StudentLeave[] | 'failed'>();
  useEffect(() => {
    setLeaves(undefined);
    return watchStudentLeaves(school, today, setLeaves, () =>
      setLeaves('failed'),
    );
  }, [school, today]);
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
}: {
  school: DocumentReference;
  actorUid: string;
  /** Current students to choose from when no student is fixed. */
  students: { id: string; name: string }[];
  /** When set, the leave is for this student and no selector is shown. */
  studentId?: string;
  leaves: StudentLeave[] | 'failed' | undefined;
}) {
  const { t } = useLocale();
  const id = useId();
  const today = schoolDayAt(Date.now());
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
      ? leaves.filter((leave) => !selected || leave.studentId === selected)
      : [];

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
                <AttendanceConfirmationAction
                  className="secondary-button"
                  label={t(
                    `Cancel leave ${formatRange(leave)} for ${nameOf(leave.studentId)}`,
                    `取消 ${nameOf(leave.studentId)} ${formatRange(leave)} 的请假`,
                  )}
                  question={t('Cancel this leave?', '取消这次请假？')}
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
