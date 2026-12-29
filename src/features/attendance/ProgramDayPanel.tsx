import { useEffect, useId, useState } from 'react';
import type { DocumentReference } from 'firebase/firestore';
import { useLocale } from '../../app/locale';
import { useAttendanceLock } from './useAttendanceLock';
import { useSchoolDay } from './useSchoolDay';
import { watchOpeningTime } from '../admin/schoolOpeningTime';
import {
  holidayDays,
  programKind,
  type SchoolCalendar,
} from '../admin/schoolCalendar';
import {
  addDayListEntries,
  enrollmentOf,
  programWindowEnd,
  listedStudents,
  removeProgramEnrollment,
  watchProgramEnrollments,
  watchStudentEnrollments,
  type EnrollmentMap,
  type ProgramEnrollment,
} from './studentPrograms';

/** Student enrollments, staff and display (undefined while loading). */
export function useStudentEnrollments(school: DocumentReference) {
  const [map, setMap] = useState<EnrollmentMap | 'failed'>();
  useEffect(
    () => watchStudentEnrollments(school, setMap, () => setMap('failed')),
    [school],
  );
  return map;
}

/**
 * Picks the students for weekend and holiday program days in the next two
 * months. Several days and several students can be chosen at once; each
 * student is listed per day, and only the listed students are expected that
 * day. Anyone may join, whatever they enrolled in.
 */
export function ProgramDayPanel({
  school,
  actorUid,
  students,
  fixedDay,
}: {
  school: DocumentReference;
  actorUid: string;
  /** Current students. */
  students: { id: string; name: string }[];
  /** Today's list on the attendance page: no day choice. */
  fixedDay?: string;
}) {
  const { t, locale } = useLocale();
  const id = useId();
  const weekday = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    timeZone: 'UTC',
  });
  const today = useSchoolDay();
  const dayLock = useAttendanceLock(school, today);
  const windowEnd = programWindowEnd(today);
  const [calendar, setCalendar] = useState<SchoolCalendar | 'failed'>();
  const [enrollments, setEnrollments] = useState<
    ProgramEnrollment[] | 'failed'
  >();
  const programs = useStudentEnrollments(school);
  const [chosenDays, setChosenDays] = useState<ReadonlySet<string>>(new Set());
  const [listDay, setListDay] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [status, setStatus] = useState<
    | { kind: 'saving' | 'removed' | 'remove-failed' }
    | { kind: 'added' | 'failed'; count: number }
  >();

  useEffect(
    () =>
      watchOpeningTime(
        school,
        (hours) =>
          setCalendar(hours?.calendar ?? { closures: {}, holidayPrograms: {} }),
        () => setCalendar('failed'),
      ),
    [school],
  );
  useEffect(
    () =>
      watchProgramEnrollments(school, today, setEnrollments, () =>
        setEnrollments('failed'),
      ),
    [school, today],
  );

  // Program days from today up to two months ahead.
  // Program days and closure days (holidays, listed as holiday days) in the
  // window; a closure wins over a program on the same day.
  const days =
    calendar && calendar !== 'failed'
      ? [
          ...Object.entries(holidayDays(calendar.holidayPrograms))
            .filter(([day]) => !calendar.closures[day])
            .map(([day, programId]) => {
              const program = calendar.holidayPrograms[programId];
              return {
                day,
                name: program?.name ?? '',
                kind: program ? programKind(program) : ('holiday' as const),
              };
            }),
          ...Object.entries(calendar.closures).map(([day, name]) => ({
            day,
            name,
            kind: 'holiday' as const,
          })),
        ]
          .filter(
            ({ day }) =>
              day >= today && day <= windowEnd && (!dayLock || day !== today),
          )
          .sort((a, b) => a.day.localeCompare(b.day))
      : [];
  const listed = enrollments instanceof Array ? enrollments : [];
  const isListed = (day: string, studentId: string) =>
    listed.some((entry) => entry.day === day && entry.studentId === studentId);
  // Students on a day's list; the marker is not a student.
  const countOn = (day: string) =>
    listedStudents(listed).filter((entry) => entry.day === day).length;
  // A saved list, even an empty one, decides who comes.
  const hasList = (day: string) => listed.some((entry) => entry.day === day);
  // The days students are added to: today on the attendance page, otherwise
  // the chosen days that are still in the window.
  const targetDays = fixedDay
    ? [fixedDay]
    : days.map(({ day }) => day).filter((day) => chosenDays.has(day));
  const shownDay =
    fixedDay ??
    (days.some((entry) => entry.day === listDay)
      ? listDay
      : (targetDays[0] ?? days[0]?.day ?? ''));
  const onShownDay = listedStudents(listed)
    .filter((entry) => entry.day === shownDay)
    .map((entry) => entry.studentId);
  const nameOf = (studentId: string) =>
    students.find((student) => student.id === studentId)?.name ??
    t('Former student', '已不在名册的学员');
  // Students still missing from at least one chosen day.
  const available = students.filter(
    ({ id }) =>
      targetDays.length === 0 || targetDays.some((day) => !isListed(day, id)),
  );
  const enrollment = (studentId: string) =>
    enrollmentOf(programs instanceof Map ? programs : undefined, studentId);
  const isHolidayOnly = (studentId: string) =>
    !enrollment(studentId).regular && !enrollment(studentId).weekend;
  const weekendGroup = {
    key: 'weekend',
    title: t('Weekend program students', '周末班学员'),
    students: available.filter(({ id }) => enrollment(id).weekend),
  };
  const regularGroup = {
    key: 'regular',
    title: t('Regular program students', '常规班学员'),
    students: available.filter(
      ({ id }) => enrollment(id).regular && !enrollment(id).weekend,
    ),
  };
  const holidayGroup = {
    key: 'holiday',
    title: t('Holiday program only', '仅假期班学员'),
    students: available.filter(({ id }) => isHolidayOnly(id)),
  };
  const kindOf = (day: string) => days.find((entry) => entry.day === day)?.kind;
  // Weekend students lead when a weekend day is chosen; everyone else follows.
  const groups = targetDays.some((day) => kindOf(day) === 'weekend')
    ? [weekendGroup, regularGroup, holidayGroup]
    : [regularGroup, weekendGroup, holidayGroup];
  const chosen = [...selected].filter((studentId) =>
    available.some(({ id }) => id === studentId),
  );
  // A weekend day without a list expects its weekend students; the first
  // entry makes the list decide, so they are listed with it.
  const weekendStudentIds =
    programs instanceof Map
      ? students.filter(({ id }) => enrollment(id).weekend).map(({ id }) => id)
      : [];
  const newEntries = targetDays.flatMap((day) => {
    const ids = new Set(chosen);
    if (kindOf(day) === 'weekend' && !hasList(day))
      for (const id of weekendStudentIds) ids.add(id);
    return [...ids]
      .filter((studentId) => !isListed(day, studentId))
      .map((studentId) => ({ day, studentId }));
  });
  const dayLabel = (day: string) => {
    const name = weekday.format(new Date(`${day}T00:00:00Z`));
    return t(`${day} (${name})`, `${day}（${name}）`);
  };

  function toggle(studentIds: string[], on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const studentId of studentIds)
        if (on) next.add(studentId);
        else next.delete(studentId);
      return next;
    });
  }

  function toggleDays(dayIds: string[], on: boolean) {
    setChosenDays((current) => {
      const next = new Set(current);
      for (const day of dayIds)
        if (on) next.add(day);
        else next.delete(day);
      return next;
    });
    setStatus(undefined);
  }

  async function add() {
    if (
      (dayLock && targetDays.includes(today)) ||
      newEntries.length === 0 ||
      status?.kind === 'saving'
    )
      return;
    setStatus({ kind: 'saving' });
    try {
      const count = await addDayListEntries(school, actorUid, newEntries);
      setSelected(new Set());
      setStatus({ kind: 'added', count });
    } catch (error) {
      const added =
        error && typeof error === 'object' && 'added' in error
          ? Number(error.added)
          : 0;
      setStatus({ kind: 'failed', count: added });
    }
  }

  async function remove(studentId: string) {
    if (dayLock && shownDay === today) return;
    try {
      await removeProgramEnrollment(school, actorUid, shownDay, studentId);
      setStatus({ kind: 'removed' });
    } catch {
      setStatus({ kind: 'remove-failed' });
    }
  }

  if (calendar === 'failed' || enrollments === 'failed')
    return (
      <p role="alert">
        {t('Could not read the day lists.', '无法读取周末班或假期班名单。')}
      </p>
    );
  if (!calendar || !enrollments)
    return <p role="status">{t('Loading…', '正在读取…')}</p>;

  if (days.length === 0 && !fixedDay)
    return (
      <p className="pickup-status">
        {t(
          `No weekend or holiday program days between today and ${windowEnd}. An admin adds programs in School settings → Programs.`,
          `今天至 ${windowEnd} 没有周末班或假期班日期。请管理员先在「园所设置 → 班型」中添加。`,
        )}
      </p>
    );

  const weekendDays = days
    .filter(({ kind }) => kind === 'weekend')
    .map(({ day }) => day);
  const holidayDayIds = days
    .filter(({ kind }) => kind === 'holiday')
    .map(({ day }) => day);

  return (
    <div className="program-day-panel">
      <p className="pickup-status">
        {t(
          'A weekend program day without a saved list expects all weekend program students. Once students are added for that day, the saved list decides: the first addition also adds the weekend program students, and they can be removed in the attendance calendar. On a holiday program day or closure day, only added students show. Those expected who have not checked in count as absent. Add them ahead of time, one entry per day.',
          '周末班当天未保存名单时，所有周末班学员默认出勤；按日加入学员后以保存的名单为准（首次加入时会一并加入周末班学员，可在出勤日历中移除）。假期班或闭园日只显示加入的学员。应到而未签到的算缺席。请提前按日加入，每天单独记录。',
        )}
      </p>
      {!fixedDay && (
        <fieldset className="program-day-dates">
          <legend>
            {t(
              `1. Choose days (today to ${windowEnd})`,
              `1. 选择日期（今天至 ${windowEnd}，两个月内）`,
            )}
          </legend>
          <div className="board-links">
            {weekendDays.length > 0 && (
              <button
                type="button"
                className="secondary-button"
                onClick={() =>
                  toggleDays(
                    weekendDays,
                    !weekendDays.every((day) => chosenDays.has(day)),
                  )
                }
              >
                {weekendDays.every((day) => chosenDays.has(day))
                  ? t('Clear weekend days', '取消全部周末班日期')
                  : t('All weekend days', '全选周末班日期')}
              </button>
            )}
            {holidayDayIds.length > 0 && (
              <button
                type="button"
                className="secondary-button"
                onClick={() =>
                  toggleDays(
                    holidayDayIds,
                    !holidayDayIds.every((day) => chosenDays.has(day)),
                  )
                }
              >
                {holidayDayIds.every((day) => chosenDays.has(day))
                  ? t('Clear holiday days', '取消全部假期班日期')
                  : t('All holiday days', '全选假期班日期')}
              </button>
            )}
          </div>
          <ul>
            {days.map((entry) => (
              <li key={entry.day} data-kind={entry.kind}>
                <label>
                  <input
                    type="checkbox"
                    checked={chosenDays.has(entry.day)}
                    onChange={(event) =>
                      toggleDays([entry.day], event.currentTarget.checked)
                    }
                  />
                  <span>
                    {dayLabel(entry.day)}
                    <span className="student-program-badge">
                      {entry.kind === 'weekend'
                        ? t('Weekend', '周末班')
                        : t('Holiday', '假期班')}
                    </span>
                    {/* The name only when it says more than the kind. */}
                    {entry.name !==
                      (entry.kind === 'weekend'
                        ? t('Weekend', '周末班')
                        : t('Holiday', '假期班')) && entry.name}
                  </span>
                  <small>
                    {t(
                      `${countOn(entry.day)} listed`,
                      `已有 ${countOn(entry.day)} 人`,
                    )}
                  </small>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <section aria-labelledby={`${id}-add`} className="program-day-add">
        <h4 id={`${id}-add`}>
          {fixedDay
            ? t('Add students', '加入学生')
            : t('2. Choose students', '2. 选择学生（全部当前学员）')}
        </h4>
        {!fixedDay && targetDays.length === 0 ? (
          <p className="pickup-status">
            {t('Choose at least one day first.', '请先选择至少一个日期。')}
          </p>
        ) : available.length === 0 ? (
          <p className="pickup-status">
            {fixedDay
              ? t(
                  'Every current student is on this day.',
                  '所有当前学员都已加入当天名单。',
                )
              : t(
                  'Every current student is already on all the chosen days.',
                  '所有当前学员都已在所选日期的名单中。',
                )}
          </p>
        ) : (
          groups
            .filter((group) => group.students.length > 0)
            .map((group) => {
              const allChosen = group.students.every(({ id }) =>
                selected.has(id),
              );
              return (
                <fieldset key={group.key} className="program-day-group">
                  <legend>
                    {group.title} <span>{group.students.length}</span>
                  </legend>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() =>
                      toggle(
                        group.students.map(({ id }) => id),
                        !allChosen,
                      )
                    }
                  >
                    {allChosen
                      ? t('Clear', '取消全选')
                      : t('Select all', '全选')}
                  </button>
                  <ul>
                    {group.students.map((student) => {
                      const onSome = targetDays.filter((day) =>
                        isListed(day, student.id),
                      ).length;
                      return (
                        <li key={student.id}>
                          <label>
                            <input
                              type="checkbox"
                              checked={selected.has(student.id)}
                              onChange={(event) =>
                                toggle(
                                  [student.id],
                                  event.currentTarget.checked,
                                )
                              }
                            />
                            {student.name}
                            {onSome > 0 && (
                              <small>
                                {t(
                                  ` (already on ${onSome} of the days)`,
                                  `（已在其中 ${onSome} 天）`,
                                )}
                              </small>
                            )}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </fieldset>
              );
            })
        )}
        <div className="board-links">
          <button
            className="primary-button"
            type="button"
            disabled={newEntries.length === 0 || status?.kind === 'saving'}
            onClick={() => void add()}
          >
            {status?.kind === 'saving'
              ? t('Saving…', '正在保存…')
              : fixedDay
                ? t(`Add ${chosen.length}`, `加入 ${chosen.length} 名学生`)
                : t(
                    `Add ${chosen.length} student(s) to ${targetDays.length} day(s)`,
                    `把 ${chosen.length} 名学生加入 ${targetDays.length} 天`,
                  )}
          </button>
        </div>
        {status?.kind === 'added' && (
          <p role="status">
            {t(
              `${status.count} day entries added.`,
              `已加入 ${status.count} 条（按人按天计）。`,
            )}
          </p>
        )}
        {status?.kind === 'failed' && (
          <p role="alert">
            {status.count > 0
              ? t(
                  `${status.count} entries added, the rest were not. Check the connection and try again.`,
                  `已加入 ${status.count} 条，其余未加入，请检查网络后重试。`,
                )
              : t(
                  'Could not add the students. Check the connection and try again.',
                  '无法加入学生，请检查网络后重试。',
                )}
          </p>
        )}
      </section>
      <section aria-labelledby={`${id}-list`} className="student-leave-list">
        <h4 id={`${id}-list`}>
          {fixedDay
            ? t('Today’s list', '今日名单')
            : t('3. Day lists', '3. 每日名单')}{' '}
          {fixedDay && <span>{onShownDay.length}</span>}
        </h4>
        {!fixedDay && (
          <label className="family-field">
            {t('Day', '日期')}
            <select
              value={shownDay}
              onChange={(event) => {
                setListDay(event.currentTarget.value);
                setStatus(undefined);
              }}
            >
              {days.map((entry) => (
                <option key={entry.day} value={entry.day}>
                  {dayLabel(entry.day)} ·{' '}
                  {entry.kind === 'weekend'
                    ? t('Weekend', '周末班')
                    : t('Holiday', '假期班')}{' '}
                  · {t(`${countOn(entry.day)}`, `${countOn(entry.day)} 人`)}
                </option>
              ))}
            </select>
          </label>
        )}
        {onShownDay.length === 0 ? (
          <p className="pickup-status">{t('None', '暂无')}</p>
        ) : (
          <ul>
            {[...onShownDay]
              .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
              .map((studentId) => (
                <li key={studentId}>
                  <div>
                    <strong>{nameOf(studentId)}</strong>
                    {enrollment(studentId).weekend && (
                      <span className="student-program-badge">
                        {t('Weekend', '周末班')}
                      </span>
                    )}
                    {isHolidayOnly(studentId) && (
                      <span className="student-program-badge">
                        {t('Holiday only', '仅假期班')}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="secondary-button"
                    aria-label={t(
                      `Remove ${nameOf(studentId)} from ${shownDay}`,
                      `把 ${nameOf(studentId)} 移出 ${shownDay}`,
                    )}
                    onClick={() => void remove(studentId)}
                  >
                    {t('Remove', '移除')}
                  </button>
                </li>
              ))}
          </ul>
        )}
        {status?.kind === 'removed' && (
          <p role="status">{t('Removed.', '已移除。')}</p>
        )}
        {status?.kind === 'remove-failed' && (
          <p role="alert">
            {t('Could not remove. Please try again.', '无法移除，请重试。')}
          </p>
        )}
      </section>
    </div>
  );
}
