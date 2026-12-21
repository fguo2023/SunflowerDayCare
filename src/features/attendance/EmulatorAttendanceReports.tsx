import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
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
  enrollmentOf,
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
import { expectedOnProgramDay } from './absenceWindow';
import type { DayMark } from './AttendanceMonthSummary';
import {
  onLeaveDay,
  watchDisplayLeaves,
  type LeaveRange,
} from './studentLeaves';
import { AttendanceArchiveCorrections } from './AttendanceArchiveCorrections';
import { earliestAttendanceDay } from './attendanceReport';
import { useSchoolDay } from './useSchoolDay';
import type { DemoAttendance, DemoAttendanceByDay } from './demoAttendance';
import type { SchoolStudent } from './useStudentRoster';

export async function loadAttendanceMonth(
  school: DocumentReference,
  month: string,
  today: string,
  includeCorrections = true,
): Promise<DemoAttendanceByDay> {
  const minimumDay = earliestAttendanceDay(today);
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
      const [snapshot, corrections] = await Promise.all([
        getDocsFromServer(
          collection(
            archive,
            header?.frozen === true ? 'scheduledRecords' : 'records',
          ),
        ),
        includeCorrections
          ? getDocsFromServer(collection(archive, 'corrections'))
          : undefined,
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
            },
          }),
        };
      }
      return [day, entries] as const;
    }),
  );
  return Object.fromEntries(days);
}

type DayFilter = 'all' | 'regular' | 'weekend' | 'holiday';

export function EmulatorAttendanceReports({
  school,
  students,
  actorUid,
}: {
  school: DocumentReference;
  students: SchoolStudent[];
  actorUid: string;
}) {
  const { t } = useLocale();
  const today = useSchoolDay();
  const minimumDay = earliestAttendanceDay(today);
  const [revision, setRevision] = useState(0);
  const [dayFilter, setDayFilter] = useState<DayFilter>('all');
  // Leave over the report period, so absent students on leave read as on leave.
  const [leaves, setLeaves] = useState<LeaveRange[]>([]);
  useEffect(
    () =>
      watchDisplayLeaves(school, minimumDay, setLeaves, () => setLeaves([])),
    [school, minimumDay],
  );
  // Who was expected each day: holiday program days count only the students
  // added to that day; other days everyone but holiday-only students. The
  // holiday-only mark is the current one, not as it was on the day.
  const [calendar, setCalendar] = useState<SchoolCalendar>();
  const [programs, setPrograms] = useState<EnrollmentMap>();
  const [enrollments, setEnrollments] = useState<ProgramEnrollment[]>([]);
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
        setEnrollments([]),
      ),
    [school, minimumDay],
  );
  const expectedOn = useCallback(
    (studentId: string, day: string) => {
      const schedule = scheduleOn(calendar, day);
      const listed = enrollments.some(
        (entry) => entry.day === day && entry.studentId === studentId,
      );
      // On a closure day only the students listed to come are expected.
      if (schedule.kind === 'closed') return listed;
      return schedule.kind === 'holiday'
        ? expectedOnProgramDay(
            schedule.programKind,
            enrollmentOf(programs, studentId),
            listed,
            enrollments.some((entry) => entry.day === day),
          )
        : enrollmentOf(programs, studentId).regular;
    },
    [calendar, enrollments, programs],
  );
  // What ran on a day, for the program filter and the calendar marks.
  const dayKind = useCallback(
    (day: string): DayFilter | 'closed' => {
      const schedule = scheduleOn(calendar, day);
      return schedule.kind === 'holiday' ? schedule.programKind : schedule.kind;
    },
    [calendar],
  );
  // The filter keeps only the chosen kind of day, so the chart, day counts,
  // calendar and PDF all follow it.
  const loadMonth = useCallback(
    async (month: string) => {
      const records = await loadAttendanceMonth(
        school,
        month,
        today,
        attendanceArchiveEnabled,
      );
      if (dayFilter === 'all') return records;
      return Object.fromEntries(
        Object.entries(records).filter(([day]) => dayKind(day) === dayFilter),
      );
    },
    [school, today, dayFilter, dayKind],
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
      leaves.some(
        (leave) => leave.studentId === studentId && onLeaveDay(leave, day),
      ),
    [leaves],
  );

  return (
    <>
      {manualAttendanceResetEnabled && (
        <AttendanceDaySave
          school={school}
          day={today}
          actorUid={actorUid}
          students={students}
          revision={revision}
          onChanged={() => setRevision((value) => value + 1)}
        />
      )}
      <AttendanceHistory
        today={today}
        minimumDay={minimumDay}
        attendanceByDay={{}}
        students={students.map((student) => ({ ...student, classroom: '' }))}
        loadMonth={loadMonth}
        reportRevision={revision}
        onLeave={onLeave}
        expectedOn={expectedOn}
        dayMark={dayMark}
        // Until enrollments load there is no class filter, so no bar is hidden.
        studentProgram={
          programs
            ? (studentId) =>
                enrollmentOf(programs, studentId).weekend
                  ? 'weekend'
                  : 'regular'
            : undefined
        }
        extraFilters={
          <label className="family-field history-program">
            {t('Program', '班型')}
            <select
              value={dayFilter}
              aria-controls="attendance-history"
              onChange={(event) =>
                setDayFilter(event.currentTarget.value as DayFilter)
              }
            >
              <option value="all">{t('All days', '全部日期')}</option>
              <option value="regular">{t('Regular days', '常规班日')}</option>
              <option value="weekend">
                {t('Weekend program days', '周末班日')}
              </option>
              <option value="holiday">
                {t('Holiday program days', '假期班日')}
              </option>
            </select>
          </label>
        }
        renderDayDetails={
          attendanceArchiveEnabled
            ? (day) => (
                <AttendanceArchiveCorrections
                  key={day}
                  school={school}
                  students={students}
                  actorUid={actorUid}
                  day={day}
                  onSaved={() => setRevision((value) => value + 1)}
                />
              )
            : undefined
        }
      />
    </>
  );
}

// Saves today's attendance like the 20:50 save once every child is clocked
// out or absent, then returns every student to not checked in. Reset restores
// a manual save the same day only. Neither action confirms a pickup.
function AttendanceDaySave({
  school,
  day,
  actorUid,
  students,
  revision,
  onChanged,
}: {
  school: DocumentReference;
  day: string;
  actorUid: string;
  students: SchoolStudent[];
  revision: number;
  onChanged: () => void;
}) {
  const { t } = useLocale();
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
  const [now, setNow] = useState(() => Date.now());
  useEffect(
    () =>
      watchOpeningTime(
        school,
        (value) => setHours(hoursOnDay(value, day)),
        () => setHours(undefined),
      ),
    [school, day],
  );
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const closingTime = hours?.closingTime || undefined;
  const afterClosing =
    closingTime !== undefined && isAfterClosing(closingTime, now);
  // Students checked in today without a clock-out; undefined while loading.
  const [stillIn, setStillIn] = useState<{ day: string; ids: string[] }>();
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
            },
          ),
        () => setStillIn(undefined),
      ),
    [school, day],
  );
  const stillInIds = stillIn?.day === day ? stillIn.ids : undefined;
  const stillInNames = (stillInIds ?? [])
    .map((id) => students.find((student) => student.id === id)?.name ?? id)
    .sort((a, b) => a.localeCompare(b));
  const stillInMessage = (
    <p className="pickup-status" role="alert">
      {t(
        `${stillInNames.length} ${stillInNames.length === 1 ? 'student is' : 'students are'} not clocked out yet: ${stillInNames.join(', ')}. Clock out every student before saving.`,
        `还有 ${stillInNames.length} 名学员未签退：${stillInNames.join('、')}。请签退所有学员后再保存今日出勤。`,
      )}
    </p>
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
    <section className="panel attendance-save-reset" aria-live="polite">
      <h2>{t('Today’s attendance', '今日出勤')}</h2>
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
              'Today’s attendance is not saved yet. After closing time, when every student is clocked out or absent, saving records each student’s check-in and clock-out times in today’s report, then shows everyone as not checked in on the attendance screens and TV. Attendance is also saved automatically at 20:50 PT; a day saved here is skipped.',
              '今日出勤尚未保存。到关园时间后，且所有学员都已签退或缺席，保存会把每位学员今日的签到、签退时间记入报表，出勤页面和显示屏上的学员恢复为“未签到”。每天 20:50 PT 也会自动保存；已在此保存的当天将跳过自动保存。',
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
          {closingTime !== undefined && !afterClosing && (
            <p className="pickup-status" role="alert">
              {t(
                `Today’s attendance can be saved after closing time (${closingTime} PT).`,
                `关园时间（${closingTime} PT）后才能保存今日出勤。`,
              )}
            </p>
          )}
          {stillInIds !== undefined && stillInIds.length > 0 && stillInMessage}
          <AttendanceConfirmationAction
            className="primary-button"
            label={t('Save today’s attendance', '保存今日出勤')}
            question={t('Save today’s attendance?', '保存今日出勤？')}
            instruction={t(
              'Every student is clocked out or absent. Each student’s check-in and clock-out times are saved to today’s report, then every student shows as not checked in. Pickup requests and history are kept. You can reset the save today only.',
              '所有学员都已签退或缺席。每位学员今日的签到、签退时间会保存到报表，随后所有学员显示为“未签到”，接领请求及历史会保留。仅当天可以重置这次保存。',
            )}
            confirmLabel={t('Save', '保存')}
            disabled={
              busy ||
              !afterClosing ||
              stillInIds === undefined ||
              stillInIds.length > 0
            }
            onConfirm={() =>
              run(() => saveTodayAttendance(school, day, actorUid), 'saved')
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
          {state.manual ? (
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
      {/* The list above already names them once the live board catches up. */}
      {outcome === 'stillIn' && !stillInIds?.length && (
        <p className="pickup-status" role="alert">
          {t(
            'Some students are not clocked out yet. Clock out every student before saving.',
            '还有学员未签退，请签退所有学员后再保存今日出勤。',
          )}
        </p>
      )}
      {outcome === 'beforeClosing' && (
        <p className="pickup-status" role="alert">
          {t(
            'Today’s attendance can be saved only after closing time.',
            '未到关园时间，不能保存今日出勤。',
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
    </section>
  );
}
