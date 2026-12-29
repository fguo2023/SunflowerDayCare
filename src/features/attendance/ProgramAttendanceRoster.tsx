import { useAttendanceLock } from './useAttendanceLock';
import { useEffect, useState } from 'react';
import type { DocumentReference } from 'firebase/firestore';
import { useLocale } from '../../app/locale';
import { watchOpeningTime } from '../admin/schoolOpeningTime';
import {
  holidayDays,
  programKind,
  type SchoolCalendar,
} from '../admin/schoolCalendar';
import {
  adjacentMonth,
  attendanceKindFor,
  monthStart,
} from './attendanceReport';
import { useStudentEnrollments } from './ProgramDayPanel';
import {
  enrollmentOf,
  isDayListMarker,
  programWindowEnd,
  saveProgramDayRoster,
  watchProgramEnrollments,
} from './studentPrograms';
import type { SchoolStudent } from './useStudentRoster';

type ListDay = { kind: 'weekend' | 'holiday' | 'closed'; name: string };

type RosterDraft = {
  day: string;
  /** The students saved on the day's list. */
  original: ReadonlySet<string>;
  /** Who was expected when editing began (weekend default included). */
  shown: ReadonlySet<string>;
  selected: ReadonlySet<string>;
};

/** A single day's expected attendance, independent of the actual check-in records. */
export function ProgramAttendanceRoster({
  school,
  actorUid,
  students,
  today,
}: {
  school: DocumentReference;
  actorUid: string;
  students: SchoolStudent[];
  today: string;
}) {
  const { t, locale } = useLocale();
  const dayLock = useAttendanceLock(school, today);
  const windowEnd = programWindowEnd(today);
  const [calendar, setCalendar] = useState<SchoolCalendar | 'failed'>();
  const [chosenDay, setChosenDay] = useState('');
  const [browsedMonth, setBrowsedMonth] = useState<string>();
  const [snapshot, setSnapshot] = useState<
    { day: string; ids: ReadonlySet<string>; listSaved: boolean } | 'failed'
  >();
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<RosterDraft>();
  const [status, setStatus] = useState<'saving' | 'saved' | 'failed'>();
  const enrollments = useStudentEnrollments(school);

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

  // Days that use a list: weekend and holiday program days, and closure days
  // (holidays), when staff may still add students who come. A closure wins
  // over a program on the same day.
  const programDays = new Map<string, ListDay>();
  if (calendar && calendar !== 'failed') {
    const inWindow = (day: string) => day >= today && day <= windowEnd;
    for (const [day, programId] of Object.entries(
      holidayDays(calendar.holidayPrograms),
    )) {
      const program = calendar.holidayPrograms[programId];
      if (program && inWindow(day))
        programDays.set(day, {
          kind: programKind(program),
          name: program.name,
        });
    }
    for (const [day, name] of Object.entries(calendar.closures))
      if (inWindow(day)) programDays.set(day, { kind: 'closed', name });
  }
  // Program days for the whole calendar, used only for colours.
  const calendarDays =
    calendar && calendar !== 'failed'
      ? holidayDays(calendar.holidayPrograms)
      : {};
  const sortedDays = [...programDays.keys()].sort();
  const selectedDay = programDays.has(chosenDay)
    ? chosenDay
    : (sortedDays[0] ?? '');
  const selectedProgram = programDays.get(selectedDay);
  const month = browsedMonth ?? (selectedDay || today).slice(0, 7);
  const weekdayNames =
    locale === 'en'
      ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      : ['日', '一', '二', '三', '四', '五', '六'];
  const dayFormat = new Intl.DateTimeFormat(locale, {
    dateStyle: 'full',
    timeZone: 'UTC',
  });
  const monthFormat = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });

  useEffect(() => {
    if (!selectedDay) return;
    setSnapshot(undefined);
    return watchProgramEnrollments(
      school,
      selectedDay,
      (entries) =>
        setSnapshot({
          day: selectedDay,
          ids: new Set(
            entries
              .filter((entry) => !isDayListMarker(entry))
              .map(({ studentId }) => studentId),
          ),
          listSaved: entries.length > 0,
        }),
      () => setSnapshot('failed'),
      true,
    );
  }, [school, selectedDay, attempt]);

  const saved =
    snapshot && snapshot !== 'failed' && snapshot.day === selectedDay
      ? snapshot.ids
      : undefined;
  const archived = Boolean(dayLock) && selectedDay === today;
  const editing = !archived && draft?.day === selectedDay ? draft : undefined;
  const saving = status === 'saving';
  const names = new Map(students.map(({ id, name }) => [id, name]));
  const currentStudents = students
    .filter(({ active }) => active)
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  // A weekend program day with no saved list expects its weekend students;
  // once a list is saved it decides, so a weekend student can be left out.
  const weekendDay = selectedProgram?.kind === 'weekend';
  const programMap = enrollments === 'failed' ? undefined : enrollments;
  const activeStudents = currentStudents;
  const weekendIds = new Set(
    programMap
      ? currentStudents
          .filter(({ id }) => enrollmentOf(programMap, id).weekend)
          .map(({ id }) => id)
      : [],
  );
  const usesDefault =
    weekendDay &&
    snapshot !== undefined &&
    snapshot !== 'failed' &&
    snapshot.day === selectedDay &&
    !snapshot.listSaved;
  // Who is expected, as the attendance page will show it.
  const expectedIds = saved && (usesDefault ? weekendIds : saved);
  const selectedIds = editing?.selected ?? expectedIds;
  const available = editing
    ? [
        ...activeStudents,
        ...[...editing.original]
          .filter((id) => !activeStudents.some((student) => student.id === id))
          .map((id) => ({
            id,
            name: names.get(id) ?? t('Former student', '已不在名册的学员'),
            active: false,
          })),
      ]
    : [];
  // Compared with what was shown, so unticking every weekend student on a
  // day without a list counts as a change.
  const changed =
    editing !== undefined &&
    (editing.shown.size !== editing.selected.size ||
      [...editing.selected].some((id) => !editing.shown.has(id)));

  /**
   * One student on the day's list, the same card in the list and the
   * editor. Without onChange the box only shows the state.
   */
  function studentCard(
    id: string,
    name: string,
    {
      checked,
      disabled,
      onChange,
      tag,
    }: {
      checked: boolean;
      disabled?: boolean;
      onChange?: (checked: boolean) => void;
      tag?: string;
    },
  ) {
    return (
      <li key={id}>
        <label
          className="program-roster-student"
          data-static={onChange ? undefined : 'true'}
        >
          <input
            type="checkbox"
            checked={checked}
            disabled={disabled ?? !onChange}
            readOnly={!onChange}
            onChange={
              onChange
                ? (event) => onChange(event.currentTarget.checked)
                : undefined
            }
          />
          <span className="program-roster-name">{name}</span>
          {tag && <small className="program-roster-tag">{tag}</small>}
        </label>
      </li>
    );
  }

  function toggle(ids: string[], checked: boolean) {
    setDraft((current) => {
      if (!current) return;
      const selected = new Set(current.selected);
      for (const id of ids) {
        if (checked) selected.add(id);
        else selected.delete(id);
      }
      return { ...current, selected };
    });
    setStatus(undefined);
  }

  async function save() {
    if (!editing || !changed || saving || !programDays.has(editing.day)) return;
    setStatus('saving');
    try {
      await saveProgramDayRoster(
        school,
        actorUid,
        editing.day,
        editing.original,
        editing.selected,
      );
      setDraft(undefined);
      setStatus('saved');
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'confirmedRoster' in error &&
        error.confirmedRoster instanceof Set
      ) {
        setDraft({
          ...editing,
          original: error.confirmedRoster as ReadonlySet<string>,
        });
      }
      setStatus('failed');
    }
  }

  if (calendar === 'failed')
    return (
      <p role="alert">
        {t('Could not read the school calendar.', '无法读取园所日历。')}
      </p>
    );
  if (!calendar)
    return <p role="status">{t('Loading calendar…', '正在读取日历…')}</p>;
  if (!programDays.size)
    return (
      <p className="pickup-status">
        {t(
          `No weekend program, holiday program or closure day through ${windowEnd}. Add one in School settings first.`,
          `截至 ${windowEnd} 暂无周末班、假期班或闭园日，请先在园所设置中添加。`,
        )}
      </p>
    );

  const firstWeekday = monthStart(month).getUTCDay();
  const lastDay = monthStart(adjacentMonth(month, 1));
  lastDay.setUTCDate(0);
  const weeks = Math.ceil((firstWeekday + lastDay.getUTCDate()) / 7);
  const allSelected =
    activeStudents.length > 0 &&
    activeStudents.every(({ id }) => editing?.selected.has(id));
  // Whole classes at once, e.g. everyone coming on a holiday.
  const classGroups = programMap
    ? [
        {
          key: 'regular',
          label: ['regular students', '常规班学员'] as const,
          ids: activeStudents
            .filter(({ id }) => enrollmentOf(programMap, id).regular)
            .map(({ id }) => id),
        },
        {
          key: 'weekend',
          label: ['weekend students', '周末班学员'] as const,
          ids: [...weekendIds],
        },
      ]
    : [];

  return (
    <div className="program-attendance-editor">
      <div className="program-roster-calendar">
        <h3>{t('Choose an attendance date', '选择出勤日期')}</h3>
        <div className="attendance-month-controls">
          <button
            className="secondary-button month-arrow"
            type="button"
            aria-label={t('Previous month', '上个月')}
            disabled={editing !== undefined || month <= today.slice(0, 7)}
            onClick={() => setBrowsedMonth(adjacentMonth(month, -1))}
          >
            ‹
          </button>
          <time dateTime={month}>{monthFormat.format(monthStart(month))}</time>
          <button
            className="secondary-button month-arrow"
            type="button"
            aria-label={t('Next month', '下个月')}
            disabled={editing !== undefined || month >= windowEnd.slice(0, 7)}
            onClick={() => setBrowsedMonth(adjacentMonth(month, 1))}
          >
            ›
          </button>
        </div>
        <table
          className="attendance-calendar"
          aria-label={t(
            'Program attendance calendar',
            '周末班和假期班出勤日历',
          )}
        >
          <thead>
            <tr>
              {weekdayNames.map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: weeks }, (_, week) => (
              <tr key={week}>
                {weekdayNames.map((name, weekday) => {
                  const number = week * 7 + weekday - firstWeekday + 1;
                  if (number < 1 || number > lastDay.getUTCDate())
                    return <td key={name} />;
                  const day = `${month}-${String(number).padStart(2, '0')}`;
                  const program = programDays.get(day);
                  // Every day keeps its colour from the school calendar, even
                  // past or far-off days that cannot be chosen. A closure or
                  // holiday program on a weekend is shown as weekend; only
                  // weekday holidays take the holiday colour.
                  const calendarProgram = calendarDays[day]
                    ? calendar.holidayPrograms[calendarDays[day]]
                    : undefined;
                  const scheduled = calendar.closures[day]
                    ? 'closed'
                    : calendarProgram
                      ? programKind(calendarProgram)
                      : undefined;
                  const kind = scheduled
                    ? attendanceKindFor(day, scheduled)
                    : undefined;
                  return (
                    <td key={name}>
                      <button
                        type="button"
                        className="attendance-calendar-day"
                        data-mark={kind}
                        aria-pressed={day === selectedDay}
                        aria-current={day === today ? 'date' : undefined}
                        aria-label={`${dayFormat.format(new Date(`${day}T00:00:00Z`))}${program ? ` · ${program.name}` : ''}`}
                        disabled={!program || saving || editing !== undefined}
                        onClick={() => {
                          setChosenDay(day);
                          setDraft(undefined);
                          setStatus(undefined);
                        }}
                      >
                        {number}
                        {/* Weekend days are shown by colour alone. */}
                        {kind === 'holiday' && (
                          <span className="attendance-calendar-mark">
                            {t('Hol.', '假期')}
                          </span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="attendance-calendar-legend">
          <li data-mark="weekend">{t('Weekend program', '周末班')}</li>
          <li data-mark="holiday">
            {t(
              'Holiday (closure day or holiday program)',
              '假期（闭园日或假期班）',
            )}
          </li>
        </ul>
        {editing && (
          <p className="pickup-status">
            {t(
              'Save or cancel before choosing another day.',
              '请保存或取消修改后再选择其他日期。',
            )}
          </p>
        )}
      </div>
      <section
        className="program-roster-selection"
        aria-label={t('Expected students', '应出勤学员')}
      >
        <div className="program-roster-heading">
          <h3>
            {t('Expected students', '应出勤学员')}{' '}
            {selectedIds && <span>{selectedIds.size}</span>}
          </h3>
          {archived && (
            <p role="status">
              {t('Today’s roster is locked.', '今日出勤名单已锁定。')}
            </p>
          )}
          {!archived && saved && expectedIds && !editing && (
            <button
              type="button"
              className="secondary-button"
              // Weekend students start ticked when no list is saved yet.
              disabled={weekendDay && !programMap}
              onClick={() => {
                setDraft({
                  day: selectedDay,
                  original: saved,
                  shown: expectedIds,
                  selected: new Set(expectedIds),
                });
                setStatus(undefined);
              }}
            >
              {expectedIds.size > 0
                ? t('Edit list', '更改名单')
                : t('Add students', '添加出勤学员')}
            </button>
          )}
        </div>
        {selectedProgram && (
          <p className="pickup-status">
            {dayFormat.format(new Date(`${selectedDay}T00:00:00Z`))} ·{' '}
            {selectedProgram.name}
          </p>
        )}
        {selectedProgram?.kind === 'closed' && (
          <p className="pickup-status">
            {t(
              'A closure day: the school is closed for the regular program. Students added here still come, during the regular hours; only they show on the attendance page that day.',
              '闭园日：常规班当天不开园。可从常规班、周末班的全部学员中添加仍要来的学员，按常规开关园时间出勤；当天出勤页只显示添加的学员。',
            )}
          </p>
        )}
        {weekendDay && (
          <p className="pickup-status">
            {usesDefault
              ? t(
                  'No list saved for this day yet, so all weekend program students are expected. Change the list to leave someone out or add a regular student.',
                  '当天尚未保存名单，所有周末班学员默认出勤。如有周末班学员不来或要加常规班学员，请更改名单。',
                )
              : t(
                  'This day’s saved list decides who is expected.',
                  '当天已保存名单，按名单出勤。',
                )}
          </p>
        )}
        {weekendDay && enrollments === 'failed' && (
          <p role="alert">
            {t(
              'Could not read who is in the weekend program.',
              '无法读取周末班学员。',
            )}
          </p>
        )}
        {snapshot === 'failed' ? (
          <div>
            <p role="alert">
              {t('Could not read this list.', '无法读取当日名单。')}
            </p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setAttempt((value) => value + 1)}
            >
              {t('Retry', '重新读取')}
            </button>
          </div>
        ) : !saved ? (
          <p role="status">{t('Loading list…', '正在读取名单…')}</p>
        ) : editing ? (
          <>
            <div className="board-links">
              <button
                className="secondary-button"
                type="button"
                disabled={saving || activeStudents.length === 0}
                onClick={() =>
                  toggle(
                    activeStudents.map(({ id }) => id),
                    !allSelected,
                  )
                }
              >
                {allSelected
                  ? t('Clear selection', '取消全选')
                  : t('Select all students', '全选学员')}
              </button>
              {programMap &&
                classGroups.map(({ key, label, ids }) => {
                  const all =
                    ids.length > 0 &&
                    ids.every((id) => editing.selected.has(id));
                  return (
                    <button
                      key={key}
                      className="secondary-button"
                      type="button"
                      disabled={saving || ids.length === 0}
                      onClick={() => toggle(ids, !all)}
                    >
                      {all
                        ? t(`Clear ${label[0]}`, `取消${label[1]}`)
                        : t(
                            `All ${label[0]} (${ids.length})`,
                            `全选${label[1]}（${ids.length}）`,
                          )}
                    </button>
                  );
                })}
            </div>
            <ul className="program-roster-students">
              {available.map(({ id, name, active }) =>
                studentCard(id, name, {
                  checked: editing.selected.has(id),
                  disabled: saving || (!active && !editing.original.has(id)),
                  onChange: (checked) => toggle([id], checked),
                  tag: active ? undefined : t('Inactive', '已停用'),
                }),
              )}
            </ul>
            {weekendDay && editing.selected.size === 0 && (
              <p className="pickup-status">
                {t(
                  'With nobody ticked, the day has no list and all weekend program students are expected again.',
                  '全部不勾选等于没有名单，当天所有周末班学员会恢复默认出勤。',
                )}
              </p>
            )}
            <div className="confirm-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={saving}
                onClick={() => {
                  setDraft(undefined);
                  setStatus(undefined);
                }}
              >
                {t('Cancel', '取消')}
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={!changed || saving}
                onClick={() => void save()}
              >
                {saving
                  ? t('Saving…', '正在保存…')
                  : t('Save list', '保存名单')}
              </button>
            </div>
          </>
        ) : !expectedIds || expectedIds.size === 0 ? (
          <p className="pickup-status">
            {t(
              'No students have been selected for this day.',
              '当天尚未设置出勤学员。',
            )}
          </p>
        ) : (
          <ul className="program-roster-students">
            {[...expectedIds]
              .sort((a, b) =>
                (names.get(a) ?? a).localeCompare(names.get(b) ?? b, locale),
              )
              .map((id) =>
                studentCard(
                  id,
                  names.get(id) ?? t('Former student', '已不在名册的学员'),
                  { checked: true },
                ),
              )}
          </ul>
        )}
        {status === 'saved' && (
          <p role="status">{t('Attendance list saved.', '出勤名单已保存。')}</p>
        )}
        {status === 'failed' && (
          <p role="alert">
            {t(
              'Could not fully save the list. Some changes may already be saved; try again.',
              '名单未能全部保存，部分修改可能已保存，请重试。',
            )}
          </p>
        )}
      </section>
    </div>
  );
}
