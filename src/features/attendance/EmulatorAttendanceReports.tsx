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
  attendanceArchiveEnabled,
  manualAttendanceResetEnabled,
} from '../../config/firebaseEmulator';
import { SchoolTime } from '../pickup/SchoolTime';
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
  BeforeClosingError,
  isAfterClosing,
  readAttendanceSaveState,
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
        header?.archiveSource !== 'scheduled'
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
          ...(verifiedClockOut && {
            clockOut: {
              at: verifiedClockOut.toMillis(),
              method: 'manual' as const,
              // A correction recorded later has no clock-out staff.
              ...(clockOutAt !== null &&
                typeof data.clockOutByName === 'string' && {
                  byName: data.clockOutByName,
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
        loadAttendanceMonth(school, month, today, attendanceArchiveEnabled),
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
      {manualAttendanceResetEnabled && (
        <AttendanceDaySave
          onReviewClockOuts={onReviewClockOuts}
          school={school}
          day={today}
          actorUid={actorUid}
          students={students}
          revision={revision}
          expectedOn={expectedOn}
          onLeave={onLeave}
          onChanged={() => setRevision((value) => value + 1)}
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
              {attendanceArchiveEnabled && (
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

// Saves today's attendance like the 20:50 save once every child is clocked
// out or absent, then returns every student to not checked in. Reset restores
// a manual save the same day only. Neither action confirms a pickup.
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
  revision,
  expectedOn,
  onLeave,
  onChanged,
  canReset = true,
  collapsible = false,
}: {
  school: DocumentReference;
  day: string;
  actorUid: string;
  students: SchoolStudent[];
  revision: number;
  /** Whether a student is expected today; false until the plan loads. */
  expectedOn: (studentId: string, day: string) => boolean;
  onLeave: (studentId: string, day: string) => boolean;
  onChanged: () => void;
  onReviewClockOuts: () => void;
  /** False for teachers: the saved state shows, without Reset. */
  canReset?: boolean;
  /** Teachers open the panel with one button (owner, 2026-12-25). */
  collapsible?: boolean;
}) {
  const { t } = useLocale();
  const bodyId = useId();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<AttendanceSaveState | 'error'>();
  const [outcome, setOutcome] = useState<
    | 'saving'
    | 'saved'
    | 'undoing'
    | 'undone'
    | 'stillIn'
    | 'beforeClosing'
    | 'failure'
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
  // after saving only an administrator's make-up can correct it.
  const checkedIn = stillIn?.day === day ? stillIn.checkedIn : undefined;
  const { expected: expectedToday, missing: notCheckedIn } = checkedIn
    ? studentsNotCheckedIn(students, checkedIn, day, expectedOn, onLeave)
    : { expected: [], missing: [] };
  const noneCheckedIn =
    notCheckedIn.length > 0 && notCheckedIn.length === expectedToday.length;
  const notCheckedInText =
    notCheckedIn.length === 0
      ? undefined
      : noneCheckedIn
        ? t(
            `None of the ${notCheckedIn.length} expected students has been checked in. If children came today, check them in on the attendance page before saving; otherwise they are all counted absent.`,
            `今天应到的 ${notCheckedIn.length} 名学员都还没有签到。如孩子今天来过，请先到出勤页补签到再保存，否则都会记为缺席。`,
          )
        : t(
            `${notCheckedIn.length} expected ${notCheckedIn.length === 1 ? 'student has' : 'students have'} no check-in and will be counted absent: ${notCheckedIn.join(', ')}. If a child came today, check them in first.`,
            `${notCheckedIn.length} 名应到学员没有签到，保存后记为缺席：${notCheckedIn.join('、')}。如孩子今天来过，请先补签到。`,
          );
  const stillInMessage = (
    <div className="attendance-clock-out-reminder">
      <p className="pickup-status" role="alert">
        {stillInNames.length > 0
          ? t(
              `${stillInNames.length} ${stillInNames.length === 1 ? 'student is' : 'students are'} not clocked out yet: ${stillInNames.join(', ')}. Clock out every student before saving.`,
              `还有 ${stillInNames.length} 名学员未签退：${stillInNames.join('、')}。请签退所有学员后再保存今日出勤。`,
            )
          : t(
              'Some students are not clocked out yet. Clock out every student before saving.',
              '还有学员未签退，请签退所有学员后再保存今日出勤。',
            )}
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

  useEffect(() => {
    let current = true;
    readAttendanceSaveState(school, day).then(
      (next) => current && setState(next),
      () => current && setState('error'),
    );
    return () => {
      current = false;
    };
  }, [school, day, revision]);

  function run(action: () => Promise<void>, done: 'saved' | 'undone') {
    setOutcome(done === 'saved' ? 'saving' : 'undoing');
    void action().then(
      () => {
        setOutcome(done);
        onChanged();
      },
      (error: unknown) => {
        setOutcome(
          error instanceof StudentsNotClockedOutError
            ? 'stillIn'
            : error instanceof BeforeClosingError
              ? 'beforeClosing'
              : 'failure',
        );
        onChanged();
      },
    );
  }

  return (
    <section
      className="panel attendance-save-reset"
      data-collapsible={collapsible || undefined}
      aria-live="polite"
    >
      {collapsible ? (
        <h2>
          <button
            type="button"
            className="secondary-button attendance-save-toggle"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setOpen(!open)}
          >
            <span>{t('Today’s attendance', '今日出勤')}</span>
            <span aria-hidden="true" className="leave-review-chevron" />
          </button>
        </h2>
      ) : (
        <h2>{t('Today’s attendance', '今日出勤')}</h2>
      )}
      <div
        id={bodyId}
        className="attendance-save-body"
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
        {state !== undefined && state !== 'error' && !state.saved && (
          <>
            <p className="pickup-status">
              {t(
                'Once every student has clocked out or is absent, you can save today’s attendance. If families pick up early, confirm the early save when prompted.',
                '所有学员都已签退或缺席后，即可保存今日出勤。若家长提前接走所有学员，可在关园前确认保存。',
              )}
            </p>
            {stillInIds === undefined && (
              <p className="pickup-status" role="status">
                {t('Checking clock-outs…', '正在读取学员签退状态…')}
              </p>
            )}
            {hours?.closed && (
              <p className="pickup-status" role="status">
                {t(
                  `Today is a closure day (${hours.closed}). There is usually nothing to save.`,
                  `今天是闭园日（${hours.closed}），通常无需保存出勤。`,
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
              instruction={`${notCheckedInText ? `${notCheckedInText} ` : ''}${t(
                'Check that every child has left. Saving records today’s check-in and clock-out times in the report and returns the board and TV to “Not checked in”. Pickup requests and history are kept. You can reset this save today only.',
                '请确认所有孩子都已离园。保存后，今日签到和签退时间将记入报表，出勤页和显示屏会恢复为“未签到”。接领请求和历史记录会保留，仅当天可以重置。',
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
            {state.manual && !canReset ? (
              <p className="pickup-status">
                {t(
                  'If something needs correcting today, ask an administrator to reset the save.',
                  '如当天需要修改，请联系管理员重置保存。',
                )}
              </p>
            ) : state.manual ? (
              <>
                <p className="pickup-status">
                  {t(
                    'Select Reset to restore today’s attendance: the saved check-ins and clock-outs return to the attendance screens so they can be changed and saved again. Only today’s save can be reset; once the day is over it cannot be restored.',
                    '点击“重置”可恢复学员今日的出勤状态：保存时的签到、签退记录回到出勤页面，可修改后再保存。只能重置今天的保存，过了当天就无法恢复。',
                  )}
                </p>
                <AttendanceConfirmationAction
                  className="secondary-button"
                  label={t('Reset', '重置')}
                  question={t(
                    'Reset today’s save and restore attendance?',
                    '重置今日保存并恢复出勤状态？',
                  )}
                  instruction={t(
                    'Today’s report goes back to unsaved, and the saved check-ins and clock-outs return to the attendance screens and TV. A child checked in again since the save keeps the new check-in.',
                    '今日报表恢复为“未保存”，保存时的签到和签退记录回到出勤页面和显示屏。保存后又签到的学员保留新的签到记录。',
                  )}
                  confirmLabel={t('Reset', '重置')}
                  disabled={busy}
                  onConfirm={() =>
                    run(() => undoTodayAttendanceSave(school, day), 'undone')
                  }
                >
                  {t('Reset', '重置')}
                </AttendanceConfirmationAction>
              </>
            ) : (
              <p className="pickup-status">
                {t(
                  'The 20:50 automatic save cannot be reset here.',
                  '20:50 自动保存不能在此重置。',
                )}
              </p>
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
            {t('Resetting…', '正在重置…')}
          </p>
        )}
        {outcome === 'saved' && (
          <p className="pickup-status" role="status">
            {t(
              'Saved. All students now show as not checked in.',
              '已保存，所有学员现在显示为“未签到”。',
            )}
          </p>
        )}
        {outcome === 'undone' && (
          <p className="pickup-status" role="status">
            {t(
              'Reset done. Today’s attendance is restored on the attendance screens.',
              '已重置，学员今日的出勤状态已恢复到出勤页面。',
            )}
          </p>
        )}
        {outcome === 'beforeClosing' && (
          <p className="pickup-status" role="alert">
            {t(
              'The closing time could not be confirmed. Check today’s hours and try again.',
              '未能确认关园时间，请核对今天的开关园时间后重新保存。',
            )}
          </p>
        )}
        {outcome === 'failure' && (
          <p className="pickup-status" role="alert">
            {t(
              'This did not complete. A save can be reset only on the same day. Refresh and try again.',
              '操作未完成。只能在当天重置保存，请刷新后重试。',
            )}
          </p>
        )}
      </div>
    </section>
  );
}
