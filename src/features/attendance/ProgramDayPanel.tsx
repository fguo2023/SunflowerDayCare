import { useEffect, useId, useState } from 'react';
import type { DocumentReference } from 'firebase/firestore';
import { useLocale } from '../../app/locale';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import { watchOpeningTime } from '../admin/schoolOpeningTime';
import {
  holidayDays,
  programKind,
  type SchoolCalendar,
} from '../admin/schoolCalendar';
import {
  addProgramEnrollments,
  enrollmentOf,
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
 * Picks the students for a weekend or holiday program day. Several can be
 * added at once, grouped by what they enrolled in; anyone may join.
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
  /** Today's list on the attendance page: no day selector. */
  fixedDay?: string;
}) {
  const { t, locale } = useLocale();
  const id = useId();
  const weekday = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    timeZone: 'UTC',
  });
  const today = schoolDayAt(Date.now());
  const [calendar, setCalendar] = useState<SchoolCalendar | 'failed'>();
  const [enrollments, setEnrollments] = useState<
    ProgramEnrollment[] | 'failed'
  >();
  const programs = useStudentEnrollments(school);
  const [chosenDay, setChosenDay] = useState('');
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

  const days =
    calendar && calendar !== 'failed'
      ? Object.entries(holidayDays(calendar.holidayPrograms))
          .filter(([day]) => day >= today)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([day, programId]) => {
            const program = calendar.holidayPrograms[programId];
            return {
              day,
              name: program?.name ?? '',
              kind: program ? programKind(program) : ('holiday' as const),
            };
          })
      : [];
  const day =
    fixedDay ??
    (days.some((entry) => entry.day === chosenDay)
      ? chosenDay
      : (days[0]?.day ?? ''));
  const dayKind = days.find((entry) => entry.day === day)?.kind;
  const onDay = new Set(
    enrollments instanceof Array
      ? enrollments.filter((entry) => entry.day === day).map((e) => e.studentId)
      : [],
  );
  const nameOf = (studentId: string) =>
    students.find((student) => student.id === studentId)?.name ??
    t('Former student', '已不在名册的学员');
  const available = students.filter(({ id }) => !onDay.has(id));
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
  // Weekend students lead on weekend days; everyone else follows.
  const groups =
    dayKind === 'weekend'
      ? [weekendGroup, regularGroup, holidayGroup]
      : [regularGroup, weekendGroup, holidayGroup];
  const chosen = [...selected].filter((studentId) =>
    available.some(({ id }) => id === studentId),
  );

  function toggle(studentIds: string[], on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const studentId of studentIds)
        if (on) next.add(studentId);
        else next.delete(studentId);
      return next;
    });
  }

  async function add() {
    if (!day || chosen.length === 0 || status?.kind === 'saving') return;
    setStatus({ kind: 'saving' });
    try {
      const count = await addProgramEnrollments(school, actorUid, day, chosen);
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
    try {
      await removeProgramEnrollment(school, day, studentId);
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
          'No weekend or holiday program days from today on. An admin adds them in School settings → Programs.',
          '今天以后没有周末班或假期班日期。请管理员先在「园所设置 → 班型」中添加。',
        )}
      </p>
    );

  return (
    <div className="program-day-panel">
      {!fixedDay && (
        <label className="family-field">
          {t('Program day', '班型日期')}
          <select
            value={day}
            onChange={(event) => {
              setChosenDay(event.currentTarget.value);
              setSelected(new Set());
              setStatus(undefined);
            }}
          >
            {days.map((entry) => (
              <option key={entry.day} value={entry.day}>
                {entry.day} (
                {weekday.format(new Date(`${entry.day}T00:00:00Z`))}) ·{' '}
                {entry.kind === 'weekend'
                  ? t('Weekend', '周末班')
                  : t('Holiday', '假期班')}{' '}
                {entry.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="pickup-status">
        {t(
          'On a weekend or holiday program day the attendance page and TV show only the students on that day’s list; those not checked in count as absent. Any student can join, whatever they enrolled in.',
          '周末班或假期班当天，出勤页和显示屏只显示当天名单中的学生，名单中未签到的算缺席。任何学员都可以加入，不限报读班型。',
        )}
      </p>
      <section aria-labelledby={`${id}-add`} className="program-day-add">
        <h4 id={`${id}-add`}>{t('Add students', '加入学生')}</h4>
        {available.length === 0 ? (
          <p className="pickup-status">
            {t(
              'Every current student is on this day.',
              '所有当前学员都已加入当天名单。',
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
                    {group.students.map((student) => (
                      <li key={student.id}>
                        <label>
                          <input
                            type="checkbox"
                            checked={selected.has(student.id)}
                            onChange={(event) =>
                              toggle([student.id], event.currentTarget.checked)
                            }
                          />
                          {student.name}
                        </label>
                      </li>
                    ))}
                  </ul>
                </fieldset>
              );
            })
        )}
        <div className="board-links">
          <button
            className="primary-button"
            type="button"
            disabled={chosen.length === 0 || status?.kind === 'saving'}
            onClick={() => void add()}
          >
            {status?.kind === 'saving'
              ? t('Saving…', '正在保存…')
              : t(
                  `Add ${chosen.length} to ${day}`,
                  `加入 ${chosen.length} 名学生`,
                )}
          </button>
        </div>
        {status?.kind === 'added' && (
          <p role="status">
            {t(
              `${status.count} student(s) added.`,
              `已加入 ${status.count} 名学生。`,
            )}
          </p>
        )}
        {status?.kind === 'failed' && (
          <p role="alert">
            {status.count > 0
              ? t(
                  `${status.count} added, the rest were not. Check the connection and try again.`,
                  `已加入 ${status.count} 名，其余未加入，请检查网络后重试。`,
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
            : t(`On ${day}`, `${day} 名单`)}{' '}
          <span>{onDay.size}</span>
        </h4>
        {onDay.size === 0 ? (
          <p className="pickup-status">{t('None', '暂无')}</p>
        ) : (
          <ul>
            {[...onDay]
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
                      `Remove ${nameOf(studentId)} from ${day}`,
                      `把 ${nameOf(studentId)} 移出 ${day}`,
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
