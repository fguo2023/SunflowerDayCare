import type { DocumentReference } from 'firebase/firestore';
import { useEffect, useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import { SchoolTime } from '../pickup/SchoolTime';
import { schoolTimeZone } from '../pickup/schoolPickupTime';
import {
  loadAttendanceMakeups,
  MakeupExistsError,
  maxMakeupReasonLength,
  saveAttendanceMakeup,
  type AttendanceMakeup,
} from './attendanceMakeups';
import type { DemoAttendance } from './demoAttendance';

const localTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: schoolTimeZone,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** A Los Angeles wall-clock time on a day, as milliseconds. */
export function schoolTimeOn(day: string, time: string) {
  for (const zone of ['-08:00', '-07:00']) {
    const at = Date.parse(`${day}T${time}:00${zone}`);
    if (Number.isFinite(at) && localTime.format(at) === time) return at;
  }
  return undefined;
}

/**
 * Administrator: makes up attendance for a saved day when a child came but
 * was never checked in (owner, 2026-12-25). Only students who were expected
 * and have no check-in that day are offered. The saved archive is kept;
 * the report marks the day as made up, and the activity log records it.
 */
export function AttendanceMakeupPanel({
  school,
  actorUid,
  day,
  today,
  records,
  students,
  expectedOn,
  onSaved,
}: {
  school: DocumentReference;
  actorUid: string;
  day: string;
  today: string;
  /** The day's saved records, made-up ones included. */
  records: DemoAttendance | undefined;
  students: readonly { id: string; name: string; active?: boolean }[];
  expectedOn: (studentId: string, day: string) => boolean;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const [makeups, setMakeups] = useState<AttendanceMakeup[] | 'failed'>();
  const [attempt, setAttempt] = useState(0);
  const [studentId, setStudentId] = useState('');
  const [clockIn, setClockIn] = useState('');
  const [clockOut, setClockOut] = useState('');
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<
    'saving' | 'saved' | 'failed' | 'exists'
  >();
  // Today is made up only after it is saved; until then, check in as usual.
  const saved = day < today || Object.keys(records ?? {}).length > 0;
  useEffect(() => {
    if (!saved) return;
    let current = true;
    loadAttendanceMakeups(school, day).then(
      (list) => current && setMakeups(list),
      () => current && setMakeups('failed'),
    );
    return () => {
      current = false;
    };
  }, [school, day, saved, attempt]);
  if (!saved) return null;

  const candidates = students.filter(
    ({ id: student, active }) =>
      active !== false && expectedOn(student, day) && !records?.[student],
  );
  const name = (student: string) =>
    students.find(({ id: entry }) => entry === student)?.name ?? student;
  const inAt = clockIn ? schoolTimeOn(day, clockIn) : undefined;
  const outAt = clockOut ? schoolTimeOn(day, clockOut) : undefined;
  const timesProblem =
    inAt === undefined ||
    inAt > Date.now() ||
    (clockOut !== '' &&
      (outAt === undefined || outAt < inAt || outAt > Date.now()));
  const canSave =
    studentId !== '' &&
    !timesProblem &&
    reason.trim() !== '' &&
    status !== 'saving';

  async function save() {
    if (!canSave || inAt === undefined) return;
    setStatus('saving');
    try {
      await saveAttendanceMakeup(school, actorUid, day, {
        studentId,
        clockInAt: inAt,
        ...(outAt !== undefined && { clockOutAt: outAt }),
        reason,
      });
      setStudentId('');
      setClockIn('');
      setClockOut('');
      setReason('');
      setStatus('saved');
      setAttempt((value) => value + 1);
      onSaved();
    } catch (error) {
      setStatus(error instanceof MakeupExistsError ? 'exists' : 'failed');
    }
  }

  const list = Array.isArray(makeups) ? makeups : [];
  return (
    <details className="attendance-history attendance-makeup">
      <summary>
        {t(
          `Make up attendance (${candidates.length} not checked in)`,
          `补记出勤（${candidates.length} 名未签到）`,
        )}
      </summary>
      <p className="pickup-status">
        {t(
          'Only after confirming the child was at school that day. The saved record is kept; the report marks the day as made up, and it is recorded in the activity log. A make-up cannot be changed afterwards.',
          '请先核实孩子当天确实在园再补记。原始记录保留，报表标为「补记」，并记入操作记录。补记后不能修改。',
        )}
      </p>
      {candidates.length === 0 ? (
        <p className="pickup-status">
          {t(
            'Every expected student has a check-in this day.',
            '这一天应到的学员都有签到记录。',
          )}
        </p>
      ) : (
        <form
          className="attendance-makeup-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label className="family-field attendance-makeup-student">
            {t('Student', '学员')}
            <select
              required
              value={studentId}
              disabled={status === 'saving'}
              onChange={(event) => setStudentId(event.currentTarget.value)}
            >
              <option value="">{t('Choose a student', '选择学员')}</option>
              {candidates.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name}
                </option>
              ))}
            </select>
          </label>
          <label className="family-field">
            {t('Arrived', '到园时间')}
            <input
              type="time"
              required
              value={clockIn}
              disabled={status === 'saving'}
              onChange={(event) => setClockIn(event.currentTarget.value)}
            />
          </label>
          <label className="family-field">
            {t('Left (optional)', '离园时间（选填）')}
            <input
              type="time"
              value={clockOut}
              disabled={status === 'saving'}
              onChange={(event) => setClockOut(event.currentTarget.value)}
            />
          </label>
          <label className="family-field attendance-makeup-reason">
            {t('Reason', '补记原因')}
            <input
              required
              maxLength={maxMakeupReasonLength}
              value={reason}
              disabled={status === 'saving'}
              aria-describedby={`${id}-times`}
              onChange={(event) => setReason(event.currentTarget.value)}
            />
          </label>
          {clockIn !== '' && timesProblem && (
            <p role="alert" id={`${id}-times`}>
              {t(
                'Times must be on this day, not in the future, and leaving after arriving.',
                '时间须在当天、不晚于现在，且离园不早于到园。',
              )}
            </p>
          )}
          <button className="primary-button" type="submit" disabled={!canSave}>
            {status === 'saving'
              ? t('Saving…', '正在保存…')
              : t('Save make-up', '保存补记')}
          </button>
        </form>
      )}
      {status === 'saved' && (
        <p role="status">{t('Attendance made up.', '已补记出勤。')}</p>
      )}
      {status === 'exists' && (
        <p role="alert">
          {t(
            'This student was already made up for this day.',
            '这名学员当天已经补记过。',
          )}
        </p>
      )}
      {status === 'failed' && (
        <p role="alert">
          {t(
            'Not saved. Check the connection and try again.',
            '未保存，请检查网络后重试。',
          )}
        </p>
      )}
      {makeups === 'failed' && (
        <p role="alert">
          {t('Could not read make-ups.', '无法读取补记记录。')}
        </p>
      )}
      {list.length > 0 && (
        <ul className="attendance-makeup-list">
          {list.map((makeup) => (
            <li key={makeup.studentId}>
              <strong>{name(makeup.studentId)}</strong> {t('made up', '补记')}{' '}
              <SchoolTime at={makeup.clockInAt} />
              {makeup.clockOutAt !== undefined && (
                <>
                  {' – '}
                  <SchoolTime at={makeup.clockOutAt} />
                </>
              )}
              {' · '}
              {makeup.reason}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
