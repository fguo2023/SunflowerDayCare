import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useLocale } from '../../app/locale';
import {
  attendanceCorrectionsEnabled,
  manualAttendanceResetEnabled,
} from '../../config/firebaseEmulator';
import { SchoolTime } from '../pickup/SchoolTime';
import { SettingsHeading } from '../admin/SettingsHeading';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';
import { watchOpeningTime } from '../admin/schoolOpeningTime';
import {
  hoursOnDay,
  scheduleOn,
  type SchoolCalendar,
} from '../admin/schoolCalendar';
import {
  watchProgramEnrollments,
  watchStudentEnrollments,
  type EnrollmentMap,
  type ProgramEnrollment,
} from './studentPrograms';
import type { SchoolHours } from '../admin/openingTime';
import {
  AttendanceAlreadySavedError,
  BeforeClosingError,
  isAfterClosing,
  watchAttendanceSaveState,
  saveTodayAttendance,
  StudentsNotClockedOutError,
  undoTodayAttendanceSave,
  watchAttendance,
  type AttendanceSaveState,
} from './firebaseAttendance';
import { AttendanceHistory } from './AttendanceHistory';
import { createInactivityLoader } from './studentInactivity';
import type { DayMark } from './AttendanceMonthSummary';
import {
  onLeaveDay,
  watchDisplayLeaves,
  type LeaveRange,
} from './studentLeaves';
import { AttendanceArchiveCorrections } from './AttendanceArchiveCorrections';
import { loadAttendanceMakeups } from './attendanceMakeups';
import { AttendanceMakeupPanel } from './AttendanceMakeupPanel';
import {
  createAttendancePlan,
  earliestAttendanceDay,
} from './attendanceReport';
import { useSchoolDay } from './useSchoolDay';
import {
  reportTerm,
  watchSchoolTerm,
  type SchoolTermState,
} from '../admin/schoolTerm';
import type { DemoAttendance, DemoAttendanceByDay } from './demoAttendance';
import type { SchoolStudent } from './useStudentRoster';

export async function loadAttendanceMonth(
  school: DocumentReference,
  month: string,
  today: string,
  includeCorrections = true,
  // The year-end export reads a whole school year, further back than reports.
  minimumDay = earliestAttendanceDay(today),
): Promise<DemoAttendanceByDay> {
  const first = new Date(`${month}-01T00:00:00Z`);
  const dates: string[] = [];
  while (first.toISOString().slice(0, 7) === month) {
    const day = first.toISOString().slice(0, 10);
    if (day >= minimumDay && day <= today) dates.push(day);
    first.setUTCDate(first.getUTCDate() + 1);
  }
  const days = await Promise.all(
    dates.map(async (day) => {
      const archive = doc(school, 'attendanceArchives', day);
      const header =
        day === today ? (await getDocFromServer(archive)).data() : undefined;
      const entries: DemoAttendance = {};
      // Today's report appears once the day is saved, manually or at 20:50.
      if (
        day === today &&
        !(header?.scheduledAt instanceof Timestamp) &&
        (header?.archiveSource !== 'scheduled' ||
          header?.undoneAt instanceof Timestamp)
      ) {
        return [day, entries] as const;
      }
      const [snapshot, corrections, makeups] = await Promise.all([
        getDocsFromServer(
          collection(
            archive,
            header?.frozen === true ? 'scheduledRecords' : 'records',
          ),
        ),
        includeCorrections
          ? getDocsFromServer(collection(archive, 'corrections'))
          : undefined,
        // Make-ups count wherever the report runs, LAN included (owner,
        // 2026-12-26): a made-up day is attended, not absent.
        loadAttendanceMakeups(school, day),
      ]);
      const scheduledAt: unknown = header?.scheduledAt;
      const corrected = new Map(
        corrections?.docs.flatMap((record) => {
          const { recordedAt, clockOutAt } = record.data();
          if (
            !(clockOutAt instanceof Timestamp) ||
            (scheduledAt instanceof Timestamp &&
              (!(recordedAt instanceof Timestamp) ||
                recordedAt.toMillis() > scheduledAt.toMillis()))
          )
            return [];
          return [[record.id, clockOutAt] as const];
        }),
      );
      const archived = snapshot.docs
        .map((record) => ({ id: record.id, data: record.data() }))
        .sort((a, b) => a.data.generation - b.data.generation);
      for (const { id, data } of archived) {
        const { studentId, firstClockInAt, clockInAt, clockOutAt, generation } =
          data;
        if (
          typeof studentId !== 'string' ||
          !Number.isInteger(generation) ||
          !(firstClockInAt instanceof Timestamp) ||
          !(clockInAt instanceof Timestamp) ||
          (clockOutAt !== null && !(clockOutAt instanceof Timestamp))
        ) {
          throw new Error('Invalid attendance record.');
        }
        const previous = entries[studentId];
        const verifiedClockOut = clockOutAt ?? corrected.get(id);
        entries[studentId] = {
          firstClockInAt: Math.min(
            previous?.firstClockInAt ?? firstClockInAt.toMillis(),
            firstClockInAt.toMillis(),
          ),
          clockInAt: clockInAt.toMillis(),
          ...(typeof data.clockInBy === 'string' &&
            typeof data.clockInByName === 'string' && {
              clockInBy: { uid: data.clockInBy, name: data.clockInByName },
            }),
          ...(verifiedClockOut && {
            clockOut: {
              at: verifiedClockOut.toMillis(),
              method: 'manual' as const,
              // A correction recorded later has no clock-out staff.
              ...(clockOutAt !== null &&
                typeof data.clockOutByName === 'string' && {
                  byName: data.clockOutByName,
                  ...(typeof data.clockOutBy === 'string' && {
                    byUid: data.clockOutBy,
                  }),
                }),
            },
          }),
        };
      }
      // Attendance made up after saving counts where the child has no
      // check-in that day; it is marked as made up (owner, 2026-12-25).
      for (const makeup of makeups)
        entries[makeup.studentId] ??= {
          firstClockInAt: makeup.clockInAt,
          clockInAt: makeup.clockInAt,
          ...(makeup.clockOutAt !== undefined && {
            clockOut: { at: makeup.clockOutAt, method: 'manual' as const },
          }),
          madeUp: true,
        };
      return [day, entries] as const;
    }),
  );
  return Object.fromEntries(days);
}

/**
 * Students expected today, not on leave, and the names of those with no
 * check-in: saving would count them absent.
 */
export function studentsNotCheckedIn(
  students: readonly { id: string; name: string; active?: boolean }[],
  checkedIn: readonly string[],
  day: string,
  expectedOn: (studentId: string, day: string) => boolean,
  onLeave: (studentId: string, day: string) => boolean,
) {
  const expected = students.filter(
    ({ id, active }) =>
      active !== false && expectedOn(id, day) && !onLeave(id, day),
  );
  const missing = expected
    .filter(({ id }) => !checkedIn.includes(id))
    .map(({ name }) => name)
    .sort((a, b) => a.localeCompare(b));
  return { expected, missing };
}

export function EmulatorAttendanceReports({
  onReviewClockOuts,
  school,
  students,
  actorUid,
}: {
  school: DocumentReference;
  students: SchoolStudent[];
  actorUid: string;
  onReviewClockOuts: () => void;
}) {
  const today = useSchoolDay();
  const minimumDay = earliestAttendanceDay(today);
  const { t } = useLocale();
  const [revision, setRevision] = useState(0);
  const [saveState, setSaveState] = useState<AttendanceSaveState | 'error'>();
  useEffect(
    () =>
      watchAttendanceSaveState(school, today, (next) => {
        setSaveState(next);
        setRevision((value) => value + 1);
      }),
    [school, today],
  );
  // The PDF export follows the term; without one, every month can be chosen.
  const [term, setTerm] = useState<SchoolTermState>();
  useEffect(
    () => watchSchoolTerm(school, setTerm, () => setTerm(undefined)),
    [school],
  );
  // Leave over the report period, so absent students on leave read as on leave.
  const [leaves, setLeaves] = useState<LeaveRange[] | 'failed'>();
  useEffect(
    () =>
      watchDisplayLeaves(school, minimumDay, setLeaves, () =>
        setLeaves('failed'),
      ),
    [school, minimumDay],
  );
  // Monthly expectations use the current calendar, enrollment and day lists.
  const [calendar, setCalendar] = useState<SchoolCalendar>();
  const [programs, setPrograms] = useState<EnrollmentMap>();
  const [enrollments, setEnrollments] = useState<ProgramEnrollment[]>();
  useEffect(
    () =>
      watchOpeningTime(
        school,
        (hours) => setCalendar(hours?.calendar),
        () => setCalendar(undefined),
      ),
    [school],
  );
  useEffect(
    () =>
      watchStudentEnrollments(school, setPrograms, () =>
        setPrograms(undefined),
      ),
    [school],
  );
  useEffect(
    () =>
      watchProgramEnrollments(school, minimumDay, setEnrollments, () =>
        setEnrollments(undefined),
      ),
    [school, minimumDay],
  );
  const plan = useMemo(
    () =>
      calendar && programs && enrollments
        ? createAttendancePlan(calendar, programs, enrollments, minimumDay)
        : undefined,
    [calendar, programs, enrollments, minimumDay],
  );
  const expectedOn = useCallback(
    (studentId: string, day: string) => Boolean(plan?.(studentId, day)),
    [plan],
  );
  const loadInactivity = useMemo(
    () => createInactivityLoader(school, today),
    [school, today],
  );
  const loadMonth = useCallback(
    async (month: string) => {
      const [records, inactiveOn] = await Promise.all([
        loadAttendanceMonth(school, month, today, attendanceCorrectionsEnabled),
        loadInactivity(month),
      ]);
      return { records, inactiveOn };
    },
    [school, today, loadInactivity],
  );
  const dayMark = useCallback(
    (day: string): DayMark | undefined => {
      const schedule = scheduleOn(calendar, day);
      if (schedule.kind === 'closed')
        return { kind: 'closed', name: schedule.name };
      if (schedule.kind === 'holiday')
        return { kind: schedule.programKind, name: schedule.program.name };
      return undefined;
    },
    [calendar],
  );
  const onLeave = useCallback(
    (studentId: string, day: string) =>
      Array.isArray(leaves) &&
      leaves.some(
        (leave) => leave.studentId === studentId && onLeaveDay(leave, day),
      ),
    [leaves],
  );

  return (
    <>
      {(manualAttendanceResetEnabled ||
        (saveState &&
          saveState !== 'error' &&
          (saveState.saved || saveState.reopened))) && (
        <AttendanceDaySave
          key={today}
          onReviewClockOuts={onReviewClockOuts}
          school={school}
          day={today}
          actorUid={actorUid}
          students={students}
          state={saveState}
          expectedOn={expectedOn}
          onLeave={onLeave}
        />
      )}
      {leaves === 'failed' ? (
        <p role="alert">
          {t(
            'Could not load leave records. Refresh to retry the report.',
            '无法读取请假记录，请刷新后重新加载报表。',
          )}
        </p>
      ) : leaves === undefined ? (
        <p role="status">{t('Loading leave records…', '正在读取请假记录…')}</p>
      ) : (
        <AttendanceHistory
          today={today}
          term={term && reportTerm(term, today)}
          minimumDay={minimumDay}
          attendanceByDay={{}}
          students={students.map((student) => ({ ...student, classroom: '' }))}
          loadMonth={loadMonth}
          reportRevision={revision}
          onLeave={onLeave}
          expectedOn={expectedOn}
          dayMark={dayMark}
          programs={programs}
          renderDayDetails={(day, dayRecords) => (
            <>
              <AttendanceMakeupPanel
                key={`makeup-${day}`}
                school={school}
                actorUid={actorUid}
                day={day}
                today={today}
                records={dayRecords}
                students={students}
                expectedOn={expectedOn}
                onSaved={() => setRevision((value) => value + 1)}
              />
              {attendanceCorrectionsEnabled && day < today && (
                <AttendanceArchiveCorrections
                  key={day}
                  school={school}
                  students={students}
                  actorUid={actorUid}
                  day={day}
                  onSaved={() => setRevision((value) => value + 1)}
                />
              )}
            </>
          )}
        />
      )}
    </>
  );
}

/**
 * Today's save, for administrators on the report and teachers on the
 * attendance page (owner, 2026-12-25). Only an administrator can reset it.
 */
export function AttendanceDaySave({
  onReviewClockOuts,
  school,
  day,
  actorUid,
  students,
  state,
  expectedOn,
  onLeave,
  canReset = true,
  collapsible = false,
}: {
  school: DocumentReference;
  day: string;
  actorUid: string;
  students: SchoolStudent[];
  state: AttendanceSaveState | 'error' | undefined;
  /** Whether a student is expected today; false until the plan loads. */
  expectedOn: (studentId: string, day: string) => boolean;
  onLeave: (studentId: string, day: string) => boolean;
  onReviewClockOuts: () => void;
  /** False for teachers: the saved state shows, without Reset. */
  canReset?: boolean;
  /** Teachers open the panel with one button (owner, 2026-12-25). */
  collapsible?: boolean;
}) {
  const { t, w } = useLocale();
  const bodyId = useId();
  const title = w('todayAttendance');
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<
    | 'saving'
    | { confirmedFor: typeof state; duplicate: boolean }
    | 'saveFailed'
    | 'undoFailed'
    | 'undoing'
    | 'undone'
    | 'stillIn'
    | 'beforeClosing'
  >();
  // School hours; undefined while loading or unreadable.
  const [hours, setHours] = useState<SchoolHours>();
  // Capture the exact time shown in the dialog, even if closing passes while it is open.
  const [earlyClosing, setEarlyClosing] = useState<string>();
  useEffect(
    () =>
      watchOpeningTime(
        school,
        (value) => setHours(hoursOnDay(value, day)),
        () => setHours(undefined),
      ),
    [school, day],
  );
  const closingTime = hours?.closingTime || undefined;
  // Students checked in today without a clock-out; undefined while loading.
  const [stillIn, setStillIn] = useState<{
    day: string;
    ids: string[];
    checkedIn: string[];
  }>();
  const busy = outcome === 'saving' || outcome === 'undoing';
  // The transaction can finish before the archive listener catches up. A
  // later snapshot (including an admin reopening the day) takes precedence.
  const unsaved = state && state !== 'error' && !state.saved;
  const confirmation =
    unsaved && typeof outcome === 'object' && outcome.confirmedFor === state
      ? outcome
      : undefined;

  useEffect(
    () =>
      watchAttendance(
        school,
        day,
        (records) =>
          setStillIn(
            records && {
              day,
              ids: Object.entries(records)
                .filter(([, record]) => record && !record.clockOut)
                .map(([id]) => id),
              checkedIn: Object.entries(records)
                .filter(([, record]) => record?.clockInAt !== undefined)
                .map(([id]) => id),
            },
          ),
        () => setStillIn(undefined),
      ),
    [school, day],
  );
  const stillInIds = stillIn?.day === day ? stillIn.ids : undefined;
  const saveDisabled =
    busy || !closingTime || stillInIds === undefined || stillInIds.length > 0;
  const stillInNames = (stillInIds ?? [])
    .map((id) => students.find((student) => student.id === id)?.name ?? id)
    .sort((a, b) => a.localeCompare(b));
  // Expected today, not on leave and never checked in: saving counts them
  // absent. If a child came, check them in first (owner, 2026-12-25);
  // a saved day must be reopened before taking attendance again.
  const checkedIn = stillIn?.day === day ? stillIn.checkedIn : undefined;
  const { expected: expectedToday, missing: notCheckedIn } = checkedIn
    ? studentsNotCheckedIn(students, checkedIn, day, expectedOn, onLeave)
    : { expected: [], missing: [] };
  const noneCheckedIn =
    notCheckedIn.length > 0 && notCheckedIn.length === expectedToday.length;
  const notCheckedInText = notCheckedIn.length
    ? noneCheckedIn
      ? t(
          `No check-ins. Saving will mark all ${notCheckedIn.length} expected students absent.`,
          `今天应到的 ${notCheckedIn.length} 名学员均未签到，保存后将全部记为缺席。`,
        )
      : t(
          `Missing check-in, counted absent on save (${notCheckedIn.length}): ${notCheckedIn.join(', ')}.`,
          `${notCheckedIn.length} 名应到学员未签到，保存后记为缺席：${notCheckedIn.join('、')}。`,
        )
    : undefined;
  const stillInMessage = (
    <div className="attendance-clock-out-reminder">
      <p className="pickup-status" role="alert">
        {stillInNames.length > 0
          ? t(
              `${stillInNames.length} ${stillInNames.length === 1 ? 'student is' : 'students are'} not clocked out yet: ${stillInNames.join(', ')}.`,
              `还有 ${stillInNames.length} 名学员未签退：${stillInNames.join('、')}。`,
            )
          : t('Some students have not clocked out yet.', '还有学员未签退。')}
      </p>
      <button
        type="button"
        className="secondary-button"
        onClick={onReviewClockOuts}
      >
        {canReset
          ? t('Go to attendance for clock-out', '前往出勤签退')
          : t('Go to clock-out', '前往签退')}
      </button>
    </div>
  );

  function run(action: () => Promise<void>, done: 'saved' | 'undone') {
    setOutcome(done === 'saved' ? 'saving' : 'undoing');
    void action().then(
      () => {
        setOutcome(
          done === 'saved' ? { confirmedFor: state, duplicate: false } : done,
        );
      },
      (error: unknown) => {
        if (done === 'saved' && error instanceof AttendanceAlreadySavedError) {
          setOutcome({ confirmedFor: state, duplicate: true });
          return;
        }
        if (done === 'undone') {
          setOutcome('undoFailed');
          return;
        }
        setOutcome(
          error instanceof StudentsNotClockedOutError
            ? 'stillIn'
            : error instanceof BeforeClosingError
              ? 'beforeClosing'
              : 'saveFailed',
        );
      },
    );
  }

  const checkInReminder = notCheckedInText
    ? notCheckedInText +
      ' ' +
      t(
        'If any attended, cancel and check them in first.',
        '如有学员实际到园，请取消并先补签到。',
      ) +
      ' '
    : '';

  function attendanceHelp() {
    if (state === undefined || state === 'error' || (collapsible && !open))
      return;
    if (confirmation) return;
    if (!state.saved)
      return t(
        'Save after all students have clocked out or are absent. Check in anyone who attended but was missed. If all children leave early, you can confirm an early save.',
        '所有学员签退或确认缺席后即可保存。来园但漏签到的学员，请先补签到。若已全部提前离园，可在关园前确认保存。',
      );
    return canReset
      ? t(
          'Only an administrator can reopen today’s archive. Save again after corrections.',
          '仅管理员可在当天撤销归档。修改完成后请重新保存。',
        )
      : t(
          'Ask an administrator to reopen today’s archive before correcting attendance.',
          '如需修改今日出勤，请联系管理员撤销归档。',
        );
  }

  const help = attendanceHelp();
  return (
    <section
      className="panel attendance-save-reset"
      data-collapsible={collapsible || undefined}
      aria-labelledby={`${bodyId}-heading`}
    >
      <SettingsHeading
        id={`${bodyId}-heading`}
        title={title}
        heading={
          collapsible ? (
            <button
              type="button"
              className="secondary-button attendance-save-toggle"
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={() => setOpen(!open)}
            >
              <span>
                {(state && state !== 'error' && state.saved) || confirmation
                  ? t('Today’s attendance saved', '今日出勤已保存')
                  : title}
              </span>
              <span aria-hidden="true" className="leave-review-chevron" />
            </button>
          ) : undefined
        }
      >
        {help && <p>{help}</p>}
      </SettingsHeading>
      <div
        id={bodyId}
        className="attendance-save-body"
        aria-live="polite"
        hidden={collapsible && !open}
      >
        {state === undefined && (
          <p className="pickup-status">{t('Checking…', '正在读取…')}</p>
        )}
        {state === 'error' && (
          <p className="pickup-status" role="alert">
            {t(
              'The save status could not be loaded. Refresh and try again.',
              '无法读取保存状态，请刷新后重试。',
            )}
          </p>
        )}
        {confirmation && (
          <p className="pickup-status attendance-saved-status" role="status">
            {confirmation.duplicate
              ? t(
                  'Today’s attendance was already saved. The original record was kept. Refresh to see the save time.',
                  '今日出勤已保存，已保留原记录，无需重复保存。请刷新查看保存时间。',
                )
              : t(
                  'Today’s attendance is saved. Waiting for the save time. Refresh if it does not appear.',
                  '今日出勤已保存，正在同步保存时间。若迟迟未显示，请刷新页面。',
                )}
          </p>
        )}
        {unsaved && !confirmation && (
          <>
            {stillInIds === undefined && (
              <p className="pickup-status" role="status">
                {t('Checking clock-outs…', '正在读取学员签退状态…')}
              </p>
            )}
            {hours?.closed && (
              <p className="pickup-status" role="status">
                {t(
                  `Today is a closure day (${hours.closed}).`,
                  `今天是闭园日（${hours.closed}）。`,
                )}
              </p>
            )}
            {hours?.programName && (
              <p className="pickup-status" role="status">
                {t(
                  `Today runs the holiday program ${hours.programName} (${hours.openingTime}–${hours.closingTime} PT).`,
                  `今天按假期班「${hours.programName}」运行（${hours.openingTime}–${hours.closingTime} PT）。`,
                )}
              </p>
            )}
            {hours !== undefined && !closingTime && (
              <p className="pickup-status" role="alert">
                {t(
                  'Set the closing time in School settings before saving today’s attendance.',
                  '请先在学校设置中设定关园时间，才能保存今日出勤。',
                )}
              </p>
            )}
            {(stillInNames.length > 0 || outcome === 'stillIn') &&
              stillInMessage}
            {notCheckedInText && (
              <p
                className="pickup-status attendance-save-unchecked"
                role="alert"
              >
                {notCheckedInText}
              </p>
            )}
            <AttendanceConfirmationAction
              className="primary-button"
              label={t('Save today’s attendance', '保存今日出勤')}
              key={closingTime}
              onOpen={() =>
                setEarlyClosing(
                  closingTime && !isAfterClosing(closingTime)
                    ? closingTime
                    : undefined,
                )
              }
              question={
                earlyClosing
                  ? t(
                      `Closing time is ${earlyClosing} PT. Save today’s attendance early?`,
                      `还没到关园时间（${earlyClosing} PT），是否现在保存今日出勤？`,
                    )
                  : t('Save today’s attendance?', '保存今日出勤？')
              }
              instruction={`${checkInReminder}${t(
                'Confirm every child has left. The board keeps today’s times. Check-in and clock-out will be locked until an administrator reopens today’s archive or the next day begins.',
                '请确认所有孩子都已离园。保存后保留今日签到、签退记录，并锁定签到和签退。管理员可在当天撤销归档，次日自动开启新一天。',
              )}`}
              confirmLabel={
                earlyClosing ? t('Save now', '现在保存') : t('Save', '保存')
              }
              confirmDisabled={saveDisabled}
              disabled={saveDisabled}
              onConfirm={() =>
                run(
                  () =>
                    saveTodayAttendance(school, day, actorUid, earlyClosing),
                  'saved',
                )
              }
            >
              {t('Save today’s attendance', '保存今日出勤')}
            </AttendanceConfirmationAction>
          </>
        )}
        {state !== undefined && state !== 'error' && state.saved && (
          <>
            <p className="pickup-status attendance-saved-status" role="status">
              {state.manual
                ? t('Today’s attendance is saved (', '今日出勤状态已保存（')
                : t(
                    'Today’s attendance was saved automatically (',
                    '今日出勤状态已自动保存（',
                  )}
              <SchoolTime at={state.savedAt} shortZone />
              {t(').', '）。')}
            </p>
            {canReset && (
              <AttendanceConfirmationAction
                className="secondary-button"
                label={t('Reopen attendance', '撤销归档')}
                question={t(
                  'Reopen today’s attendance?',
                  '撤销今日归档并解锁出勤？',
                )}
                instruction={t(
                  'Everyone on staff can check students in and out again. Today’s existing times are kept. Save again after corrections to update the report.',
                  '保留已有签到和签退记录，老师和管理员可继续签到、签退。今日报表恢复为未保存，修改完成后请重新保存。',
                )}
                confirmLabel={t('Reopen attendance', '撤销归档')}
                disabled={busy}
                onConfirm={() =>
                  run(() => undoTodayAttendanceSave(school, day), 'undone')
                }
              >
                {t('Reopen attendance', '撤销归档')}
              </AttendanceConfirmationAction>
            )}
          </>
        )}
        {outcome === 'saving' && (
          <p className="pickup-status" role="status">
            {t('Saving…', '正在保存…')}
          </p>
        )}
        {outcome === 'undoing' && (
          <p className="pickup-status" role="status">
            {t('Reopening…', '正在撤销归档…')}
          </p>
        )}
        {outcome === 'undone' && unsaved && (
          <p className="pickup-status" role="status">
            {t(
              'Reopened. Save again after corrections.',
              '已撤销归档。修改后请重新保存。',
            )}
          </p>
        )}
        {outcome === 'saveFailed' && unsaved && (
          <p className="pickup-status" role="alert">
            {t(
              'Could not confirm the save. Refresh and check today’s attendance status before trying again.',
              '暂时无法确认保存结果，请先刷新核对今日出勤状态，再决定是否重试。',
            )}
          </p>
        )}
        {outcome === 'beforeClosing' && unsaved && (
          <p className="pickup-status" role="alert">
            {t(
              'The closing time could not be confirmed. Check today’s hours and try again.',
              '未能确认关园时间，请核对今天的开关园时间后重新保存。',
            )}
          </p>
        )}
        {outcome === 'undoFailed' &&
          state &&
          state !== 'error' &&
          state.saved && (
            <p className="pickup-status" role="alert">
              {t(
                'Action failed. Only today’s archive can be reopened. Refresh and try again.',
                '操作未完成。只能撤销当天的归档，请刷新后重试。',
              )}
            </p>
          )}
      </div>
    </section>
  );
}
