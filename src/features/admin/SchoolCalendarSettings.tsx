import { Fragment, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import { SettingsHeading } from './SettingsHeading';
import { useSchoolMinute } from '../attendance/useSchoolDay';
import { validSchoolHours, type SchoolHours } from './openingTime';
import {
  addClosureRange,
  calendarProblem,
  closureRanges,
  commonHolidays,
  daysBetween,
  defaultWeekendDays,
  holidayDays,
  holidayOptions,
  hoursOnDay,
  isCalendarDay,
  isHolidayMonthDay,
  programKind,
  sharedClosureHours,
  maxCustomHolidays,
  maxProgramNameLength,
  weekendProgramFor,
  type CalendarProblem,
  type ClosureHours,
  type ClosureRange,
  type HolidayProgram,
  type SchoolCalendar,
} from './schoolCalendar';

type SaveCalendar = (calendar: SchoolCalendar) => Promise<void>;

function useProblemText() {
  const { t } = useLocale();
  return (problem: CalendarProblem | 'failed') =>
    ({
      'closure-name': t(
        'Each closure day needs a valid date and a name of at most 40 characters.',
        '每个闭园日都需要有效日期和不超过 40 个字的名称。',
      ),
      'too-many-closures': t(
        'Up to 120 closure days can be saved.',
        '最多可保存 120 个闭园日。',
      ),
      'custom-holiday-invalid': t(
        'Enter a valid month, day and holiday name.',
        '请选择有效的月份、日期并填写假日名称。',
      ),
      'too-many-custom-holidays': t(
        `Up to ${maxCustomHolidays} custom common holidays can be saved.`,
        `最多可保存 ${maxCustomHolidays} 个自定义常见假日。`,
      ),
      'program-invalid': t(
        'Check the name, dates and hours: the end date cannot be before the start date, and closing must be later than opening.',
        '请检查名称、日期和时间：结束日期不能早于开始日期，关园时间须晚于开园时间。',
      ),
      'program-overlap': t(
        'Two holiday programs, or two weekend programs, cannot share a day.',
        '两个假期班（或两个周末班）的日期不能重叠。',
      ),
      'too-many-programs': t(
        'Up to 24 weekend and holiday programs can be saved.',
        '周末班和假期班合计最多 24 个。',
      ),
      'too-many-days': t(
        'Weekend and holiday programs can cover up to 400 days in total.',
        '周末班和假期班合计最多 400 天。',
      ),
      'closure-hours-invalid': t(
        'Check the opening hours of the holidays: closing must be later than opening.',
        '请检查假期的开园时间：关园时间须晚于开园时间。',
      ),
      failed: t(
        'Could not save. Check the connection and try again.',
        '无法保存，请检查网络后重试。',
      ),
    })[problem];
}

const dayFormats = {
  en: new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }),
};

/** How a closure day opens, while it is being chosen. */
type HoursChoice = 'closed' | ClosureHours['source'];

type HoursEditor = {
  /** The row being edited: a preset day or the first day of a range. */
  key: string;
  days: string[];
  /** Empty for the whole range. */
  selectedDay: string;
  /** Each day's hours, kept here until the editor is confirmed. */
  staged: Record<string, ClosureHours>;
  choice: HoursChoice | undefined;
  openingTime: string;
  closingTime: string;
};

const maxDay = (a: string, b: string) => (a > b ? a : b);

/**
 * The gold hours chip shared by closure days and programs (owner,
 * 2026-12-30): just the times on one line; the words and time zone are for
 * screen readers and the hover hint.
 */
function HoursChip({
  openingTime,
  closingTime,
  description,
}: {
  openingTime: string;
  closingTime: string;
  description: string;
}) {
  return (
    <span
      className="school-calendar-hours"
      data-open="true"
      title={description}
    >
      <span className="visually-hidden">{description}</span>
      <span aria-hidden="true">
        {openingTime}–{closingTime}
      </span>
    </span>
  );
}

/**
 * Closure days (闭园日) for a chosen year within the window around the
 * opening day (`historyStart` to `windowEnd`): common holidays plus custom
 * days. A closure day stays closed unless it is set to
 * open with the regular, the weekend or its own hours.
 */
export function ClosureDaysSettings({
  calendar,
  regularHours,
  today,
  historyStart = today,
  windowEnd = `${Number(today.slice(0, 4)) + 2}-12-31`,
  onSave,
}: {
  calendar: SchoolCalendar;
  regularHours: SchoolHours;
  today: string;
  /** First past day whose closures are still shown, read-only. */
  historyStart?: string;
  /** Last day whose closures are shown and can be added. */
  windowEnd?: string;
  onSave: SaveCalendar;
}) {
  const { t, locale } = useLocale();
  const problemText = useProblemText();
  const thisYear = Number(today.slice(0, 4));
  const lastYear = Math.max(Number(windowEnd.slice(0, 4)), thisYear);
  const firstYear = Math.min(Number(historyStart.slice(0, 4)), thisYear);
  const years = Array.from(
    { length: lastYear - firstYear + 1 },
    (_, index) => firstYear + index,
  );
  const [year, setYear] = useState(thisYear);
  const [draft, setDraft] = useState<Record<string, string>>();
  const [holidayDraft, setHolidayDraft] = useState<Record<string, string>>();
  const [hoursDraft, setHoursDraft] = useState<Record<string, ClosureHours>>();
  const [hoursEditor, setHoursEditor] = useState<HoursEditor>();
  /** The first day of the range whose removal waits for confirmation. */
  const [removingRange, setRemovingRange] = useState<string>();
  const [holidayEditor, setHolidayEditor] = useState<{
    original?: string;
    month: string;
    day: string;
    name: string;
  }>();
  const [editingRange, setEditingRange] = useState<ClosureRange>();
  // The form for other closure days opens on Add and closes once added
  // (owner, 2026-12-26).
  const [rangeFormOpen, setRangeFormOpen] = useState(false);
  const [customStartDay, setCustomStartDay] = useState('');
  const [customEndDay, setCustomEndDay] = useState('');
  const [customName, setCustomName] = useState('');
  const rangeStartInput = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<
    | CalendarProblem
    | 'failed'
    | 'saving'
    | 'saved'
    | 'custom-invalid'
    | 'custom-after-term'
    | 'holiday-duplicate'
    | 'closure-duplicate'
    | 'hours-invalid'
  >();
  const closures = draft ?? calendar.closures;
  const customHolidays = holidayDraft ?? calendar.customHolidays ?? {};
  // Hours of days that are no longer closures are dropped.
  const closureHours = Object.fromEntries(
    Object.entries(hoursDraft ?? calendar.closureHours ?? {}).filter(
      ([day]) => day in closures,
    ),
  );
  const time = useSchoolMinute();
  const opening = hoursOnDay(regularHours, today)?.openingTime;
  const cutoff = opening && opening < '08:30' ? opening : '08:30';
  // A holiday is past once today's opening time (at most 08:30) has come.
  const pastPreset = (day: string) =>
    day < today || (day === today && time >= cutoff);
  const options = holidayOptions(year, customHolidays);
  const standardDays = commonHolidays(year);
  const knownPresets = [...standardDays, ...options];
  const visibleClosures = Object.fromEntries(
    Object.entries(closures).filter(
      ([day]) => day >= historyStart && day <= windowEnd,
    ),
  );
  // A range owns every date it covers, even when a preset falls inside it.
  const custom = closureRanges(visibleClosures, today).filter(
    ({ startDate, endDate, name }) =>
      startDate <= `${year}-12-31` &&
      endDate >= `${year}-01-01` &&
      (startDate !== endDate ||
        !knownPresets.some(
          (preset) =>
            preset.day === startDate &&
            preset.name.some((presetName) => presetName === name),
        )),
  );
  const presets = options.filter(({ day }) => {
    if (
      custom.some(
        ({ startDate, endDate }) => day >= startDate && day <= endDate,
      )
    )
      return false;
    return pastPreset(day)
      ? day >= historyStart && day in closures
      : day <= windowEnd;
  });
  const standardPresets = presets.filter(({ customDate }) => !customDate);
  const recurringPresets = presets.filter(({ customDate }) => customDate);
  const yearClosures = Object.keys(closures).filter((day) =>
    day.startsWith(`${year}-`),
  ).length;
  // New closure days start today or later, within the term.
  const canAddRange = year >= thisYear && windowEnd > today;
  const busy = status === 'saving';
  const dirty =
    draft !== undefined ||
    holidayDraft !== undefined ||
    hoursDraft !== undefined;
  const hasRegularHours = validSchoolHours(regularHours);
  const hasWeekend = Object.values(calendar.holidayPrograms).some(
    (program) => programKind(program) === 'weekend',
  );

  function change(next: Record<string, string>, hours = closureHours) {
    // Dropping a date must also remove its opening if it is added back later.
    if (
      hours !== closureHours ||
      Object.keys(closureHours).some((day) => !(day in next))
    ) {
      setHoursDraft(
        Object.fromEntries(
          Object.entries(hours).filter(([day]) => day in next),
        ),
      );
    }
    setHoursEditor(undefined);
    setRemovingRange(undefined);
    setDraft(next);
    setStatus(undefined);
  }

  function clearRangeEditor() {
    setEditingRange(undefined);
    setRangeFormOpen(false);
    setCustomStartDay('');
    setCustomEndDay('');
    setCustomName('');
  }

  function removeRange(range: ClosureRange) {
    const next = { ...closures };
    for (const day of daysBetween(range.startDate, range.endDate))
      delete next[day];
    return next;
  }

  function formatDay(day: string, includeYear = false) {
    const date = dayFormats[locale].format(new Date(`${day}T00:00:00Z`));
    return includeYear
      ? t(`${date}, ${day.slice(0, 4)}`, `${day.slice(0, 4)}年${date}`)
      : date;
  }

  const sourceName = (source: ClosureHours['source']) =>
    ({
      regular: t('regular hours', '常规班时间'),
      weekend: t('weekend hours', '周末班时间'),
      custom: t('custom hours', '自定义时间'),
    })[source];

  /**
   * When a range's days differ, the days that open as gold chips, one per
   * run of consecutive days with the same hours, in place of the single
   * chip. Closed days are left out.
   */
  function dailyHoursList(days: string[]) {
    if (sharedClosureHours(days, closureHours) !== 'mixed') return null;
    const runs: { start: string; end: string; hours: ClosureHours }[] = [];
    for (const day of days) {
      const hours = closureHours[day];
      const last = runs.at(-1);
      if (!hours) continue;
      if (
        last &&
        last.end === days[days.indexOf(day) - 1] &&
        last.hours.openingTime === hours.openingTime &&
        last.hours.closingTime === hours.closingTime
      )
        last.end = day;
      else runs.push({ start: day, end: day, hours });
    }
    const short = (day: string) =>
      `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
    return (
      <ul
        className="school-calendar-daily-hours"
        aria-label={t(
          'Days that open; the other days stay closed',
          '开园日期和时间，其余日期闭园',
        )}
      >
        {runs.map(({ start, end, hours }) => (
          <li key={start} className="school-calendar-hours" data-open="true">
            <span>
              {short(start)}
              {end !== start && `–${short(end)}`}
            </span>{' '}
            {hours.openingTime}–{hours.closingTime}
          </li>
        ))}
      </ul>
    );
  }

  /** The hours of a closure day as a short chip. */
  function hoursChip(days: string[]) {
    const first = sharedClosureHours(days, closureHours);
    if (!first) return null;
    if (first === 'mixed')
      return (
        <span className="school-calendar-hours" data-open="mixed">
          {days.every((day) => closureHours[day])
            ? t('Hours vary by day', '每天的开园时间不同')
            : t('Some days open', '部分日期开园')}
        </span>
      );
    // Just the hours, in gold, on one line; the source is in the hint.
    return (
      <HoursChip
        openingTime={first.openingTime}
        closingTime={first.closingTime}
        description={`${t('Open', '开园')} ${first.openingTime}–${first.closingTime} · ${sourceName(first.source)}`}
      />
    );
  }

  /** Shows the staged hours of the selected day, or of the whole range. */
  function editorView(
    editor: Pick<HoursEditor, 'key' | 'days' | 'selectedDay' | 'staged'>,
  ): HoursEditor {
    const shared = sharedClosureHours(
      editor.selectedDay ? [editor.selectedDay] : editor.days,
      editor.staged,
    );
    const current = shared === 'mixed' ? undefined : shared;
    return {
      ...editor,
      choice: shared === 'mixed' ? undefined : (current?.source ?? 'closed'),
      openingTime: current?.openingTime ?? regularHours.openingTime,
      closingTime: current?.closingTime ?? regularHours.closingTime,
    };
  }

  function openHoursEditor(key: string, days: string[]) {
    const staged: Record<string, ClosureHours> = {};
    for (const day of days)
      if (closureHours[day]) staged[day] = closureHours[day];
    setHoursEditor(editorView({ key, days, selectedDay: '', staged }));
    setStatus(undefined);
  }

  const editorTargets = (editor: HoursEditor) =>
    editor.selectedDay ? [editor.selectedDay] : editor.days;

  /**
   * Stages a choice for the selected day, or for every day of the range. The
   * editor keeps it while the admin moves to another day; nothing changes on
   * the page until Confirm and save.
   */
  function stage(
    editor: HoursEditor,
    choice: HoursChoice,
    openingTime = editor.openingTime,
    closingTime = editor.closingTime,
  ): HoursEditor {
    const staged = { ...editor.staged };
    for (const day of editorTargets(editor)) {
      const weekend = weekendProgramFor(calendar.holidayPrograms, day);
      if (choice === 'closed') delete staged[day];
      else if (choice === 'regular')
        staged[day] = {
          source: 'regular',
          openingTime: regularHours.openingTime,
          closingTime: regularHours.closingTime,
        };
      else if (choice === 'weekend' && weekend)
        staged[day] = {
          source: 'weekend',
          programId: weekend[0],
          openingTime: weekend[1].openingTime,
          closingTime: weekend[1].closingTime,
        };
      else if (choice === 'custom')
        staged[day] = { source: 'custom', openingTime, closingTime };
    }
    return { ...editor, staged, choice, openingTime, closingTime };
  }

  const sameHours = (a?: ClosureHours, b?: ClosureHours) =>
    JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

  /** Applies every staged day, then saves the closure days with them. */
  function confirmHours(editor: HoursEditor) {
    const invalid = editor.days.find(
      (day) => editor.staged[day] && !validSchoolHours(editor.staged[day]),
    );
    if (invalid) {
      setHoursEditor(
        editorView({
          ...editor,
          selectedDay: editor.days.length > 1 ? invalid : '',
        }),
      );
      setStatus('hours-invalid');
      return;
    }
    const next = { ...closureHours };
    for (const day of editor.days) {
      const hours = editor.staged[day];
      if (hours) next[day] = hours;
      else delete next[day];
    }
    const changed = JSON.stringify(next) !== JSON.stringify(closureHours);
    setHoursEditor(undefined);
    setStatus(undefined);
    if (!changed && !dirty) return;
    // Kept on the page as well, so a failed save can be tried again.
    if (changed) setHoursDraft(next);
    void saveAll(next);
  }

  function hoursEditorFor(key: string) {
    if (hoursEditor?.key !== key) return null;
    const editor = hoursEditor;
    const targets = editorTargets(editor);
    const weekend = weekendProgramFor(
      calendar.holidayPrograms,
      editor.selectedDay || editor.days[0],
    );
    const weekendEverywhere = targets.every((day) =>
      weekendProgramFor(calendar.holidayPrograms, day),
    );
    const changedDays = editor.days.filter(
      (day) => !sameHours(editor.staged[day], closureHours[day]),
    ).length;
    const choices: { value: HoursChoice; label: string; disabled?: boolean }[] =
      [
        { value: 'closed', label: t('Closed', '闭园（不开园）') },
        {
          value: 'regular',
          label: `${t('Regular hours', '常规班时间')}${hasRegularHours ? ` ${regularHours.openingTime}–${regularHours.closingTime}` : ''}`,
          disabled: !hasRegularHours,
        },
        {
          value: 'weekend',
          label: weekend
            ? `${t('Weekend hours', '周末班时间')} ${weekend[1].openingTime}–${weekend[1].closingTime}`
            : t(
                'Weekend hours (no weekend program)',
                '周末班时间（尚未设置周末班）',
              ),
          disabled: !hasWeekend || !weekendEverywhere,
        },
        { value: 'custom', label: t('Custom hours', '自定义时间') },
      ];
    return (
      <fieldset className="school-calendar-hours-editor" disabled={busy}>
        <legend>
          {editor.days.length > 1
            ? t('Holiday hours', '假期开闭园时间')
            : t('Opening on this day', '当天开园时间')}
        </legend>
        {editor.days.length > 1 && (
          <label className="family-field">
            <span>{t('Apply to', '适用日期')}</span>
            <select
              value={editor.selectedDay}
              onChange={(event) => {
                setHoursEditor(
                  editorView({
                    ...editor,
                    selectedDay: event.currentTarget.value,
                  }),
                );
                setStatus(undefined);
              }}
            >
              <option value="">
                {t(
                  `Entire range (${editor.days.length} days)`,
                  `整段假期（共 ${editor.days.length} 天）`,
                )}
              </option>
              {editor.days.map((day) => {
                const hours = editor.staged[day];
                return (
                  <option key={day} value={day}>
                    {formatDay(day, true)} ·{' '}
                    {hours
                      ? `${hours.openingTime}–${hours.closingTime}`
                      : t('Closed', '闭园')}
                  </option>
                );
              })}
            </select>
          </label>
        )}
        {editor.choice === undefined && (
          <p className="pickup-status">
            {t(
              'Hours vary. Select a date above to change one day; a choice here replaces every day.',
              '每天安排不同。要改一天，请在上方选择日期；在这里选择会覆盖各天的设置。',
            )}
          </p>
        )}
        <div className="school-calendar-hours-choices">
          {choices.map(({ value, label, disabled }) => (
            <label key={value}>
              <input
                type="radio"
                name={`closure-hours-${key}`}
                checked={editor.choice === value}
                disabled={disabled}
                onChange={() => {
                  setStatus(undefined);
                  setHoursEditor(stage(editor, value));
                }}
              />
              {label}
            </label>
          ))}
        </div>
        {editor.choice === 'custom' && (
          <div className="school-program-fields">
            <label className="family-field">
              {t('Opening time', '开园时间')}
              <input
                type="time"
                step={60}
                required
                value={editor.openingTime}
                onChange={(event) => {
                  setHoursEditor(
                    stage(editor, 'custom', event.currentTarget.value),
                  );
                  setStatus(undefined);
                }}
              />
            </label>
            <label className="family-field">
              {t('Closing time', '关园时间')}
              <input
                type="time"
                step={60}
                required
                value={editor.closingTime}
                onChange={(event) => {
                  setHoursEditor(
                    stage(
                      editor,
                      'custom',
                      editor.openingTime,
                      event.currentTarget.value,
                    ),
                  );
                  setStatus(undefined);
                }}
              />
            </label>
          </div>
        )}
        <details className="school-inline-help">
          <summary>{t('How attendance works', '如何计算应到？')}</summary>{' '}
          <p className="pickup-status">
            {editor.choice === 'closed'
              ? t(
                  'Closed: students added to that day’s attendance list can still check in during the regular hours.',
                  '闭园：如在出勤名单中为当天添加了学员，仍按常规班时间签到。',
                )
              : t(
                  'Open: only the students added to that day’s attendance list are expected, during these hours. Regular and weekend hours follow later changes to those programs.',
                  '开园：当天按这个时间，只有加入当天出勤名单的学员算应到。选常规班或周末班时间时，以后更改该班型的时间也会跟着更新。',
                )}
          </p>
        </details>
        {editor.days.length > 1 && changedDays > 0 && (
          <p className="pickup-status" role="status">
            {t(
              `${changedDays} day${changedDays === 1 ? '' : 's'} changed. Choose another date, or Confirm and save when done.`,
              `已修改 ${changedDays} 天。可继续选择其他日期，全部设好后点「确定并保存」。`,
            )}
          </p>
        )}
        {status === 'hours-invalid' && (
          <p role="alert">
            {t(
              'Closing must be later than opening on the same day.',
              '关园时间必须晚于同一天的开园时间。',
            )}
          </p>
        )}
        <div className="school-settings-actions">
          <button
            type="button"
            className="primary-button"
            disabled={editor.choice === undefined && changedDays === 0}
            onClick={() => confirmHours(editor)}
          >
            {t('Confirm and save', '确定并保存')}
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setHoursEditor(undefined);
              setStatus(undefined);
            }}
          >
            {changedDays > 0
              ? t('Cancel changes', '放弃修改')
              : t('Cancel', '取消')}
          </button>
        </div>
      </fieldset>
    );
  }

  const hoursButton = (key: string, days: string[]) => (
    <button
      type="button"
      className="secondary-button"
      aria-expanded={hoursEditor?.key === key}
      disabled={busy || hoursEditor?.key === key}
      onClick={() => openHoursEditor(key, days)}
    >
      {/* Once any day opens, the button says it changes those hours. */}
      {days.some((day) => closureHours[day])
        ? t('Change hours', '更改开园时间')
        : t('Set opening hours', '设置开园时间')}
    </button>
  );

  async function saveAll(hours = closureHours) {
    const next = {
      ...calendar,
      closures,
      customHolidays,
      closureHours: hours,
    };
    const problem = calendarProblem(next);
    if (problem) {
      setStatus(problem);
      return;
    }
    setStatus('saving');
    try {
      await onSave(next);
      setDraft(undefined);
      setHolidayDraft(undefined);
      setHoursDraft(undefined);
      setHoursEditor(undefined);
      setStatus('saved');
    } catch {
      setStatus('failed');
    }
  }

  const saveButton = (
    <button
      className="primary-button"
      type="button"
      disabled={busy || !dirty || hoursEditor !== undefined}
      onClick={() => void saveAll()}
    >
      {busy ? t('Saving…', '正在保存…') : t('Save closure days', '保存闭园日')}
    </button>
  );

  return (
    <section
      className="panel school-settings school-calendar"
      aria-labelledby="closure-days-heading"
    >
      <SettingsHeading
        id="closure-days-heading"
        title={t('Closure days', '假期（闭园日）')}
      >
        <p className="pickup-status">
          {t(
            `Choose the holidays of each year, up to ${formatDay(windowEnd, true)}. The regular program is closed on these days and parents get no closing reminder. To open on a holiday, choose Set opening hours: regular hours, weekend hours or custom hours. Students who come that day are added in the weekend / holiday attendance list below the attendance list; only they are expected.`,
            `按年份选择假期，可设置到${formatDay(windowEnd, true)}。这些日子常规班不开园，家长也不会收到关园提醒。假期要开园时，点击「设置开园时间」，选择常规班时间、周末班时间或自定义时间。当天来的学员在出勤页下方的「周末班 / 假期班出勤名单」中添加，只有他们算应到。`,
          )}
        </p>
        <p>
          {t(
            'For one closure day, use the same start and end date. Holidays within a break appear only on its card. Under Set opening hours, choose one date or the entire range. Confirm and save also saves any pending closure changes.',
            '只闭园一天时，起止日期选同一天。假期内的常见假日只在假期卡片中显示。点「设置开园时间」，在「适用日期」中选一天或整段假期。点「确定并保存」会一并保存其他待保存的闭园日修改。',
          )}
        </p>
        {historyStart < today && (
          <p className="pickup-status">
            {t(
              `Past closure days since ${formatDay(historyStart, true)} are listed as Past and cannot be changed (within the term, not before the school started using the app or a finished clearing).`,
              `自${formatDay(historyStart, true)}起已过的闭园日标为「已过」，只能查看，不能修改（只显示本周期内的，不早于园所开始使用的那天或已清除的日期）。`,
            )}
          </p>
        )}
        {windowEnd <= today && (
          <p className="pickup-status">
            {t(
              'To set holidays after today, first set the new term under New term.',
              '要设置今天以后的假期，请先在「新学期开园」中重新设置开园日与结束日。',
            )}
          </p>
        )}
      </SettingsHeading>
      <div className="school-calendar-toolbar">
        <div
          className="school-calendar-years"
          role="group"
          aria-label={t('Year', '年份')}
        >
          {years.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === year}
              disabled={busy}
              onClick={() => {
                setYear(value);
                clearRangeEditor();
                setHoursEditor(undefined);
                setStatus(undefined);
              }}
            >
              {t(String(value), `${value} 年`)}
            </button>
          ))}
        </div>
        <p className="pickup-status school-calendar-count">
          {t(
            `${yearClosures} closure day${yearClosures === 1 ? '' : 's'} in ${year}`,
            `${year} 年共 ${yearClosures} 个闭园日`,
          )}
        </p>
        {saveButton}
      </div>
      {(dirty || hoursEditor) && !status && (
        <p className="pickup-status" role="status">
          {hoursEditor
            ? t(
                'Apply or cancel the hours before saving.',
                '请先确认或取消开闭园时间，再保存闭园日。',
              )
            : t('Changes are not saved yet.', '修改尚未保存。')}
        </p>
      )}
      <fieldset className="school-calendar-presets" disabled={busy}>
        <legend>{t('Common holidays', '常见假日')}</legend>
        {presets.length === 0 && (
          <p className="pickup-status">
            {t(
              'No common holidays are available for this year. Choose another year above.',
              '本年已无可选的常见假日，请在上方选择其他年份。',
            )}
          </p>
        )}
        {[...standardPresets, ...recurringPresets].map(
          ({ day, name, customDate }, index) => {
            const past = pastPreset(day);
            return (
              <Fragment key={day}>
                {customDate && index === standardPresets.length && (
                  <h3 className="school-calendar-preset-heading">
                    {t('Custom common holidays', '自定义常见假日')}
                  </h3>
                )}
                <div
                  className="school-calendar-option"
                  data-selected={day in closures}
                  data-past={past || undefined}
                >
                  <label className="school-calendar-check">
                    <input
                      type="checkbox"
                      disabled={!isCalendarDay(day) || past}
                      checked={day in closures}
                      onChange={(event) => {
                        const next = { ...closures };
                        if (event.currentTarget.checked)
                          next[day] = t(name[0], name[1]);
                        else delete next[day];
                        change(next);
                      }}
                    />
                    <span>
                      {t(name[0], name[1])}
                      {past && (
                        <span className="school-calendar-past">
                          {t('Past', '已过')}
                        </span>
                      )}
                    </span>
                    <time dateTime={isCalendarDay(day) ? day : customDate}>
                      {isCalendarDay(day)
                        ? formatDay(day)
                        : t(
                            'Feb 29 (no date this year)',
                            '2月29日（本年无此日）',
                          )}
                    </time>
                  </label>
                  {day in closures && hoursChip([day])}
                  {!past && (day in closures || customDate) && (
                    <div className="school-calendar-option-actions">
                      {day in closures && hoursButton(day, [day])}
                      {customDate && (
                        <>
                          <button
                            type="button"
                            className="secondary-button"
                            disabled={busy}
                            onClick={() => {
                              const [month, date] = customDate.split('-');
                              setHolidayEditor({
                                original: customDate,
                                month,
                                day: date,
                                name: name[0],
                              });
                              setStatus(undefined);
                            }}
                          >
                            {t('Edit', '更改')}
                          </button>
                          <button
                            type="button"
                            className="secondary-button"
                            disabled={busy}
                            onClick={() => {
                              const next = { ...customHolidays };
                              delete next[customDate];
                              setHolidayDraft(next);
                              if (holidayEditor?.original === customDate)
                                setHolidayEditor(undefined);
                              setStatus(undefined);
                            }}
                          >
                            {t('Remove', '移除')}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {hoursEditorFor(day)}
                </div>
              </Fragment>
            );
          },
        )}
      </fieldset>
      {holidayEditor ? (
        <div className="school-calendar-holiday-editor">
          <h3>
            {holidayEditor.original
              ? t('Edit common holiday', '更改常见假日')
              : t('Add common holiday', '添加常见假日')}
          </h3>
          <div className="school-calendar-add">
            <label className="family-field">
              {t('Month', '月份')}
              <select
                value={holidayEditor.month}
                disabled={busy}
                onChange={(event) =>
                  setHolidayEditor({
                    ...holidayEditor,
                    month: event.currentTarget.value,
                  })
                }
              >
                <option value="">{t('Select', '请选择')}</option>
                {Array.from({ length: 12 }, (_, index) =>
                  String(index + 1).padStart(2, '0'),
                ).map((month) => (
                  <option key={month} value={month}>
                    {month}
                  </option>
                ))}
              </select>
            </label>
            <label className="family-field">
              {t('Day', '日期')}
              <select
                value={holidayEditor.day}
                disabled={busy}
                onChange={(event) =>
                  setHolidayEditor({
                    ...holidayEditor,
                    day: event.currentTarget.value,
                  })
                }
              >
                <option value="">{t('Select', '请选择')}</option>
                {Array.from({ length: 31 }, (_, index) =>
                  String(index + 1).padStart(2, '0'),
                ).map((day) => (
                  <option key={day} value={day}>
                    {day}
                  </option>
                ))}
              </select>
            </label>
            <label className="family-field">
              {t('Name', '名称')}
              <input
                value={holidayEditor.name}
                maxLength={maxProgramNameLength}
                disabled={busy}
                onChange={(event) =>
                  setHolidayEditor({
                    ...holidayEditor,
                    name: event.currentTarget.value,
                  })
                }
              />
            </label>
            <div className="school-settings-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => {
                  const monthDay = `${holidayEditor.month}-${holidayEditor.day}`;
                  const name = holidayEditor.name.trim();
                  if (
                    !isHolidayMonthDay(monthDay) ||
                    !name ||
                    name.length > maxProgramNameLength
                  ) {
                    setStatus('custom-holiday-invalid');
                    return;
                  }
                  const date = `${year}-${monthDay}`;
                  if (
                    monthDay !== holidayEditor.original &&
                    (monthDay in customHolidays ||
                      standardDays.some(({ day }) => day === date) ||
                      date in closures)
                  ) {
                    setStatus('holiday-duplicate');
                    return;
                  }
                  const next = { ...customHolidays };
                  if (holidayEditor.original)
                    delete next[holidayEditor.original];
                  next[monthDay] = name;
                  if (Object.keys(next).length > maxCustomHolidays) {
                    setStatus('too-many-custom-holidays');
                    return;
                  }
                  setHolidayDraft(next);
                  setHolidayEditor(undefined);
                  setStatus(undefined);
                }}
              >
                {holidayEditor.original
                  ? t('Confirm changes', '确认更改')
                  : t('Add', '添加')}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => {
                  setHolidayEditor(undefined);
                  setStatus(undefined);
                }}
              >
                {t('Cancel', '取消')}
              </button>
            </div>
          </div>
          <details className="school-inline-help">
            <summary>{t('Repeating holidays', '每年如何设置？')}</summary>{' '}
            <p className="pickup-status">
              {t(
                'The date repeats each year. Select it in the holiday list for each year you intend to close.',
                '日期每年重复，在需要闭园的年份勾选该假日。',
              )}
            </p>
          </details>
          {status === 'holiday-duplicate' && (
            <p role="alert">
              {t(
                'This date already has a holiday. Use the existing holiday or choose Set opening hours on its range.',
                '该日期已有假日。请使用原有假日，或在所属假期中点「设置开园时间」。',
              )}
            </p>
          )}
          {(status === 'custom-holiday-invalid' ||
            status === 'too-many-custom-holidays') && (
            <p role="alert">{problemText(status)}</p>
          )}
        </div>
      ) : (
        <div className="school-settings-actions">
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={() => {
              setHolidayEditor({ month: '', day: '', name: '' });
              setStatus(undefined);
            }}
          >
            {t('Add common holiday', '添加常见假日')}
          </button>
        </div>
      )}
      <div className="school-calendar-custom">
        {/* Framed like Common holidays, so both lists read alike. */}
        <fieldset className="school-calendar-presets school-calendar-ranges">
          <legend>{t('Other closure days', '其他闭园日')}</legend>
          {custom.length === 0 && (
            <p className="pickup-status">
              {t('No other closure days yet.', '尚未添加其他闭园日。')}
            </p>
          )}
          {custom.map((range) => {
            const key = `range-${range.startDate}`;
            const days = daysBetween(range.startDate, range.endDate);
            const past = range.endDate < today;
            const rangeText =
              range.endDate === range.startDate
                ? formatDay(range.startDate)
                : t(
                    `${formatDay(range.startDate)} to ${formatDay(range.endDate)}`,
                    `${formatDay(range.startDate)}至${formatDay(range.endDate)}`,
                  );
            return (
              <div
                className="school-calendar-range"
                key={range.startDate}
                data-past={past || undefined}
              >
                <div className="school-range-title">
                  <span className="school-range-name">
                    {range.name}
                    {past && (
                      <span className="school-calendar-past">
                        {t('Past', '已过')}
                      </span>
                    )}
                  </span>
                </div>
                <div className="school-calendar-range-dates">
                  <time dateTime={range.startDate}>
                    {formatDay(
                      range.startDate,
                      range.startDate.slice(0, 4) !== range.endDate.slice(0, 4),
                    )}
                  </time>
                  {range.endDate !== range.startDate && (
                    <time dateTime={range.endDate}>
                      {t('to ', '至 ')}
                      {formatDay(
                        range.endDate,
                        range.startDate.slice(0, 4) !==
                          range.endDate.slice(0, 4),
                      )}
                    </time>
                  )}
                </div>
                {dailyHoursList(days) ?? hoursChip(days)}
                {!past && (
                  <div className="school-calendar-option-actions">
                    {hoursButton(key, days)}
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEditingRange(range);
                        setCustomStartDay(range.startDate);
                        setCustomEndDay(range.endDate);
                        setCustomName(range.name);
                        setRangeFormOpen(true);
                        setStatus(undefined);
                        requestAnimationFrame(() =>
                          rangeStartInput.current?.focus(),
                        );
                      }}
                    >
                      {t('Change dates', '更改闭园日期')}
                    </button>
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={busy || removingRange === range.startDate}
                      aria-expanded={removingRange === range.startDate}
                      onClick={() => {
                        setRemovingRange(range.startDate);
                        setHoursEditor(undefined);
                        setStatus(undefined);
                      }}
                    >
                      {t('Remove', '移除')}
                    </button>
                  </div>
                )}
                {removingRange === range.startDate && (
                  <div className="school-range-confirm">
                    <p role="alert">
                      {t(
                        `Remove “${range.name}” (${rangeText})?${days.some((day) => closureHours[day]) ? ' Its opening hours are removed too.' : ''} Choose Save closure days afterwards to apply it.`,
                        `确定移除「${range.name}」（${rangeText}）吗？${days.some((day) => closureHours[day]) ? '已设置的开园时间也会一并清除。' : ''}移除后点「保存闭园日」生效。`,
                      )}
                    </p>
                    <div className="school-settings-actions">
                      <button
                        className="primary-button delete-school-button"
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          change(removeRange(range));
                          if (editingRange?.startDate === range.startDate)
                            clearRangeEditor();
                        }}
                      >
                        {t('Confirm removal', '确认移除')}
                      </button>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => setRemovingRange(undefined)}
                      >
                        {t('Cancel', '取消')}
                      </button>
                    </div>
                  </div>
                )}
                {hoursEditorFor(key)}
              </div>
            );
          })}
        </fieldset>
        {canAddRange && !rangeFormOpen && (
          <div className="school-settings-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={busy}
              onClick={() => {
                setRangeFormOpen(true);
                setStatus(undefined);
                requestAnimationFrame(() => rangeStartInput.current?.focus());
              }}
            >
              {t('Add closure days', '添加闭园日')}
            </button>
          </div>
        )}
        {rangeFormOpen && (
          <div className="school-calendar-range-form">
            <h4>
              {editingRange
                ? t('Edit closure days', '更改闭园日')
                : t('Add closure days', '添加闭园日')}
            </h4>
            <p className="pickup-status">
              {t(
                `Within this term, up to ${formatDay(windowEnd, true)}. For one day, use the same date twice.`,
                `须在本周期内，最晚到${formatDay(windowEnd, true)}。只闭园一天时，开始和结束选同一天。`,
              )}
            </p>
            <div className="school-calendar-add school-range-fields">
              <label className="family-field">
                {t('From', '开始日期')}
                <input
                  ref={rangeStartInput}
                  type="date"
                  value={customStartDay}
                  min={maxDay(today, `${editingRange ? thisYear : year}-01-01`)}
                  max={
                    editingRange || `${year}-12-31` > windowEnd
                      ? windowEnd
                      : `${year}-12-31`
                  }
                  disabled={busy}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setCustomStartDay(value);
                    setCustomEndDay((current) =>
                      !value || !current || current < value ? value : current,
                    );
                    setStatus(undefined);
                  }}
                />
              </label>
              <label className="family-field">
                {t('To', '结束日期')}
                <input
                  type="date"
                  value={customEndDay}
                  min={customStartDay || maxDay(today, `${year}-01-01`)}
                  max={windowEnd}
                  disabled={busy}
                  onChange={(event) => {
                    setCustomEndDay(event.currentTarget.value);
                    setStatus(undefined);
                  }}
                />
              </label>
              <label className="family-field">
                {t('Name', '名称')}
                <input
                  value={customName}
                  maxLength={maxProgramNameLength}
                  placeholder={t('e.g. Staff training', '例如：教师培训')}
                  disabled={busy}
                  onChange={(event) => {
                    setCustomName(event.currentTarget.value);
                    setStatus(undefined);
                  }}
                />
              </label>
              <button
                className="secondary-button"
                type="button"
                disabled={busy}
                onClick={() => {
                  // The read-only portion of an ongoing break is a separate card.
                  if (
                    (editingRange
                      ? customStartDay < `${thisYear}-01-01`
                      : !customStartDay.startsWith(`${year}-`)) ||
                    customStartDay < today ||
                    customEndDay < today
                  ) {
                    setStatus('custom-invalid');
                    return;
                  }
                  // Not past the term (owner, 2026-12-26).
                  if (customEndDay > windowEnd) {
                    setStatus('custom-after-term');
                    return;
                  }
                  if (
                    customStartDay === customEndDay &&
                    customStartDay in closures &&
                    (!editingRange ||
                      customStartDay < editingRange.startDate ||
                      customStartDay > editingRange.endDate)
                  ) {
                    setStatus('closure-duplicate');
                    return;
                  }
                  const next = addClosureRange(
                    editingRange ? removeRange(editingRange) : closures,
                    customStartDay,
                    customEndDay,
                    customName,
                  );
                  if (typeof next === 'string') {
                    setStatus(next === 'invalid' ? 'custom-invalid' : next);
                    return;
                  }
                  // Retain per-date exceptions. An extension inherits hours only
                  // when the old range had one schedule and the day is new.
                  const kept =
                    editingRange &&
                    sharedClosureHours(
                      daysBetween(editingRange.startDate, editingRange.endDate),
                      closureHours,
                    );
                  const hours = { ...closureHours };
                  if (kept && kept !== 'mixed') {
                    for (const day of daysBetween(
                      customStartDay,
                      customEndDay,
                    )) {
                      if (!(day in closures)) hours[day] = kept;
                    }
                  }
                  change(next, hours);
                  clearRangeEditor();
                }}
              >
                {editingRange
                  ? t('Confirm changes', '确认更改')
                  : t('Add', '添加')}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => {
                  clearRangeEditor();
                  setStatus(undefined);
                }}
              >
                {t('Cancel', '取消')}
              </button>
            </div>
          </div>
        )}
        {status === 'closure-duplicate' && (
          <p role="alert">
            {t(
              'This day is already scheduled. Choose Set opening hours on the existing holiday or range, then select the date.',
              '这一天已设置过。请在原假日或假期的「设置开园时间」中调整当天时间。',
            )}
          </p>
        )}
        {status === 'custom-after-term' && (
          <p role="alert">
            {t(
              `Closure days must be within this term, up to ${formatDay(windowEnd, true)}. For later days, set the next term under New term first.`,
              `闭园日须在本周期内，最晚到${formatDay(windowEnd, true)}。更晚的日期请先在「新学期开园」中设置下一个周期。`,
            )}
          </p>
        )}
        {status === 'custom-invalid' && (
          <p role="alert">
            {t(
              'Enter a name and valid start and end dates. The end date cannot be before the start date, and past days cannot be added.',
              '请填写名称和有效的起止日期，结束日期不能早于开始日期，也不能添加已过的日期。',
            )}
          </p>
        )}
        {status === 'too-many-closures' && (
          <p role="alert">{problemText(status)}</p>
        )}
      </div>
      <div className="school-settings-actions">
        {saveButton}
        {dirty && (
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft(undefined);
              setHolidayDraft(undefined);
              setHoursDraft(undefined);
              setHoursEditor(undefined);
              setHolidayEditor(undefined);
              clearRangeEditor();
              setStatus(undefined);
            }}
          >
            {t('Discard changes', '放弃修改')}
          </button>
        )}
      </div>
      {dirty && !status && (
        <p className="pickup-status" role="status">
          {t('Changes are not saved yet.', '修改尚未保存。')}
        </p>
      )}
      {status &&
        status !== 'saving' &&
        status !== 'saved' &&
        status !== 'holiday-duplicate' &&
        status !== 'closure-duplicate' &&
        status !== 'hours-invalid' &&
        (!holidayEditor ||
          (status !== 'custom-holiday-invalid' &&
            status !== 'too-many-custom-holidays')) &&
        status !== 'too-many-closures' &&
        status !== 'custom-invalid' &&
        status !== 'custom-after-term' && (
          <p role="alert">{problemText(status)}</p>
        )}
      {status === 'saved' && (
        <p role="status">{t('Closure days saved.', '闭园日已保存。')}</p>
      )}
    </section>
  );
}

type ProgramDraft = HolidayProgram & { id?: string };

const blankProgram: ProgramDraft = {
  name: '',
  startDate: '',
  endDate: '',
  openingTime: '',
  closingTime: '',
};

/** Current students in each kind of program; undefined while loading. */
export type ProgramStudentCounts = { weekend: number; holiday: number };

/** Programs (班型): the regular program and any holiday programs. */
export function ProgramSettings({
  calendar,
  regularHours,
  today,
  onSave,
  onSaveRegular,
  studentCounts,
  term,
}: {
  calendar: SchoolCalendar;
  regularHours: SchoolHours;
  today: string;
  /** The term the weekend program runs over; it cannot be set up without. */
  term?: { startDate: string; endDate: string };
  onSave: SaveCalendar;
  onSaveRegular: (hours: SchoolHours) => Promise<void>;
  studentCounts: ProgramStudentCounts | 'failed' | undefined;
}) {
  const { t, locale } = useLocale();
  const problemText = useProblemText();
  const [editing, setEditing] = useState<ProgramDraft>();
  // The regular program's hours while they are being changed.
  const [regularDraft, setRegularDraft] = useState<{
    openingTime: string;
    closingTime: string;
  }>();
  const hasRegularHours = validSchoolHours(regularHours);
  // The program waiting for the admin to confirm its removal.
  const [removing, setRemoving] = useState<string>();
  const [status, setStatus] = useState<
    | CalendarProblem
    | 'failed'
    | 'saving'
    | 'saved'
    | 'removed'
    | 'hours-saved'
    | 'hours-invalid'
  >();
  const busy = status === 'saving';
  // Days each program actually runs, after holidays take over weekends.
  const runDays = Object.entries(holidayDays(calendar.holidayPrograms));
  const daysOf = (id: string) => runDays.filter(([, owner]) => owner === id);
  // Weekend programs first, then any holiday programs, each by start date.
  const programs = Object.entries(calendar.holidayPrograms).sort(
    ([, a], [, b]) =>
      Number(programKind(a) === 'holiday') -
        Number(programKind(b) === 'holiday') ||
      a.startDate.localeCompare(b.startDate),
  );
  const hasWeekend = programs.some(
    ([, program]) => programKind(program) === 'weekend',
  );

  function startWeekend() {
    setEditing({
      ...blankProgram,
      name: t('Weekend program', '周末班'),
      openingTime: regularHours.openingTime,
      closingTime: regularHours.closingTime,
      kind: 'weekend',
      weekdays: [...defaultWeekendDays],
    });
    setRegularDraft(undefined);
    setRemoving(undefined);
    setStatus(undefined);
  }

  async function saveRegular() {
    if (!regularDraft) return;
    if (!validSchoolHours(regularDraft)) {
      setStatus('hours-invalid');
      return;
    }
    setStatus('saving');
    try {
      await onSaveRegular(regularDraft);
      setRegularDraft(undefined);
      setStatus('hours-saved');
    } catch {
      setStatus('failed');
    }
  }
  const format = (day: string) =>
    dayFormats[locale].format(new Date(`${day}T00:00:00Z`));
  const weekdayName = (weekday: number) =>
    new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(2026, 0, 4 + weekday)));
  // Monday first, as on most school calendars.
  const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];

  async function save(next: SchoolCalendar, done: 'saved' | 'removed') {
    const problem = calendarProblem(next);
    if (problem) {
      setStatus(problem);
      return;
    }
    setStatus('saving');
    try {
      await onSave(next);
      setEditing(undefined);
      setStatus(done);
    } catch {
      setStatus('failed');
    }
  }

  return (
    <section
      className="panel school-settings school-programs"
      aria-labelledby="programs-heading"
    >
      <SettingsHeading id="programs-heading" title={t('Programs', '班型')}>
        <p className="pickup-status">
          {t(
            'Each day follows one program. The weekend program runs on the chosen weekdays through the term, from its opening day to its end day (set under New term). On those days its hours decide check-in, absence, the closing reminder and when the day can be saved. Teachers can check in from opening until closing; administrators and check-outs are not restricted. Holidays are set under Closure days below.',
            '每天只按一个班型运行。周末班在整个周期（「新学期开园」中设置的开园日至结束日）的指定星期几运行，这些日子的签到时间、缺席判断、关园提醒和保存时间都按周末班的时间。教师只能在开园后至关园前签到；管理员和签退不受限制。假期请在下方「假期（闭园日）」中设置。',
          )}
        </p>
      </SettingsHeading>
      <ul className="school-program-list">
        <li className="school-program" data-kind="regular">
          <div>
            <p className="school-program-name">
              {t('Regular program', '常规班')}
              <span className="school-program-kind">
                {t('Regular', '常规')}
              </span>
            </p>
            {hasRegularHours ? (
              <HoursChip
                openingTime={regularHours.openingTime}
                closingTime={regularHours.closingTime}
                description={t(
                  `Opens ${regularHours.openingTime}, closes ${regularHours.closingTime}, Pacific Time`,
                  `开园 ${regularHours.openingTime}，关园 ${regularHours.closingTime}（太平洋时间）`,
                )}
              />
            ) : (
              <p className="pickup-status">
                {t('Hours not set yet.', '尚未设置开关园时间。')}
              </p>
            )}
          </div>
          {!regularDraft && (
            <div className="board-links">
              <button
                className="secondary-button"
                type="button"
                disabled={busy}
                onClick={() => {
                  setRegularDraft({
                    openingTime: regularHours.openingTime,
                    closingTime: regularHours.closingTime,
                  });
                  setEditing(undefined);
                  setRemoving(undefined);
                  setStatus(undefined);
                }}
              >
                {hasRegularHours
                  ? t('Change hours', '更改开园时间')
                  : t('Set hours', '设置开园时间')}
              </button>
            </div>
          )}
          {regularDraft && (
            <form
              className="school-program-form school-program-hours"
              onSubmit={(event) => {
                event.preventDefault();
                void saveRegular();
              }}
            >
              <div className="school-program-fields">
                <label className="family-field">
                  {t('Opening time', '开园时间')}
                  <input
                    type="time"
                    required
                    step={60}
                    value={regularDraft.openingTime}
                    disabled={busy}
                    onChange={(event) => {
                      setRegularDraft({
                        ...regularDraft,
                        openingTime: event.currentTarget.value,
                      });
                      setStatus(undefined);
                    }}
                  />
                </label>
                <label className="family-field">
                  {t('Closing time', '关园时间')}
                  <input
                    type="time"
                    required
                    step={60}
                    value={regularDraft.closingTime}
                    disabled={busy}
                    onChange={(event) => {
                      setRegularDraft({
                        ...regularDraft,
                        closingTime: event.currentTarget.value,
                      });
                      setStatus(undefined);
                    }}
                  />
                </label>
              </div>
              {status === 'hours-invalid' && (
                <p role="alert">
                  {t(
                    'Closing must be later than opening on the same day.',
                    '关园时间必须晚于同一天的开园时间。',
                  )}
                </p>
              )}
              <div className="school-settings-actions">
                <button
                  className="primary-button"
                  type="submit"
                  disabled={busy}
                >
                  {busy
                    ? t('Saving…', '正在保存…')
                    : t('Save hours', '保存开园时间')}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setRegularDraft(undefined);
                    setStatus(undefined);
                  }}
                >
                  {t('Cancel', '取消')}
                </button>
              </div>
            </form>
          )}
        </li>
        {!hasWeekend && (
          <li className="school-program" data-kind="weekend">
            <div>
              <p className="school-program-name">
                {t('Weekend program', '周末班')}
                <span className="school-program-kind">
                  {t('Weekend', '周末班')}
                </span>
              </p>
              <p className="pickup-status">
                {term
                  ? t('Not set up yet.', '尚未设置。')
                  : t(
                      'Set the opening day and the end day under New term first.',
                      '请先在「新学期开园」中设置开园日和结束日。',
                    )}
              </p>
            </div>
            {!(editing?.kind === 'weekend' && !editing.id) && (
              <div className="board-links">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy || !hasRegularHours || !term}
                  onClick={startWeekend}
                >
                  {t('Set up weekend program', '设置周末班')}
                </button>
              </div>
            )}
          </li>
        )}
        {programs.map(([id, program]) => {
          const kind = programKind(program);
          const active = daysOf(id).some(([day]) => day === today);
          const enrolled =
            studentCounts === 'failed' ? undefined : studentCounts?.[kind];
          return (
            <li key={id} className="school-program" data-kind={kind}>
              <div>
                <p className="school-program-name">
                  {program.name}
                  <span className="school-program-kind">
                    {kind === 'weekend'
                      ? t('Weekend', '周末班')
                      : t('Holiday', '假期班')}
                  </span>
                  {active && (
                    <span className="school-program-active">
                      {t('Running today', '今天运行')}
                    </span>
                  )}
                </p>
                <p className="pickup-status">
                  {format(program.startDate)} {t('to', '至')}{' '}
                  {format(program.endDate)} ·{' '}
                  {kind === 'weekend' &&
                    `${weekdayOrder
                      .filter((day) => program.weekdays?.includes(day))
                      .map(weekdayName)
                      .join('、')} · `}
                  {t(`${daysOf(id).length} days`, `${daysOf(id).length} 天`)}
                </p>
                <HoursChip
                  openingTime={program.openingTime}
                  closingTime={program.closingTime}
                  description={t(
                    `Opens ${program.openingTime}, closes ${program.closingTime}, Pacific Time`,
                    `开园 ${program.openingTime}，关园 ${program.closingTime}（太平洋时间）`,
                  )}
                />
              </div>
              <div className="board-links">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEditing({ ...program, id });
                    setRegularDraft(undefined);
                    setRemoving(undefined);
                    setStatus(undefined);
                  }}
                >
                  {t('Change hours', '更改开园时间')}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy || removing === id}
                  onClick={() => {
                    setRemoving(id);
                    setStatus(undefined);
                  }}
                >
                  {t('Remove', '移除')}
                </button>
              </div>
              {removing === id && (
                <div className="school-program-remove">
                  {studentCounts === 'failed' ? (
                    <p role="alert">
                      {t(
                        'Could not check the students in this program, so it cannot be removed now. Reload and try again.',
                        '无法核对该班型的学员，暂时不能移除。请刷新后重试。',
                      )}
                    </p>
                  ) : enrolled === undefined ? (
                    <p role="status">
                      {t(
                        'Checking the students in this program…',
                        '正在核对该班型的学员…',
                      )}
                    </p>
                  ) : enrolled > 0 ? (
                    <p role="alert">
                      {kind === 'weekend'
                        ? t(
                            `${enrolled} current student${enrolled === 1 ? ' is' : 's are'} enrolled in the weekend program. A program can be removed only when all its students are inactive or graduated: deactivate or graduate them first, or change their program.`,
                            `还有 ${enrolled} 名当前学员报读周末班。只有该班型的学员都已停用或毕业才能移除：请先将他们停用或设为毕业，或在「学生名册 → 更改班型」中取消周末班。`,
                          )
                        : t(
                            `${enrolled} current student${enrolled === 1 ? ' comes' : 's come'} to holiday programs only. A program can be removed only when all its students are inactive or graduated: deactivate or graduate them first, or change their program.`,
                            `还有 ${enrolled} 名当前学员仅上假期班。只有该班型的学员都已停用或毕业才能移除：请先将他们停用或设为毕业，或在「学生名册 → 更改班型」中改为其他班型。`,
                          )}
                    </p>
                  ) : (
                    <p role="alert">
                      {t(
                        `Remove “${program.name}”? Its dates will follow the regular program. This cannot be undone.`,
                        `确定移除「${program.name}」吗？移除后这些日期将按常规班运行，此操作无法撤销。`,
                      )}
                    </p>
                  )}
                  <div className="board-links">
                    {enrolled === 0 && (
                      <button
                        className="primary-button delete-school-button"
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          const holidayPrograms = {
                            ...calendar.holidayPrograms,
                          };
                          delete holidayPrograms[id];
                          setRemoving(undefined);
                          void save(
                            { ...calendar, holidayPrograms },
                            'removed',
                          );
                        }}
                      >
                        {t('Remove program', '确认移除')}
                      </button>
                    )}
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={busy}
                      onClick={() => setRemoving(undefined)}
                    >
                      {enrolled === 0
                        ? t('Cancel', '取消')
                        : t('Close', '关闭')}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {editing && (
        <form
          className="school-program-form"
          onSubmit={(event) => {
            event.preventDefault();
            const { id, kind, weekdays, ...program } = editing;
            // The weekend program runs over the whole term.
            if (kind === 'weekend' && !term) return;
            const holidayPrograms = {
              ...calendar.holidayPrograms,
              [id ?? `p${Date.now().toString(36)}`]: {
                ...program,
                ...(kind === 'weekend' && term),
                name: program.name.trim(),
                ...(kind === 'weekend' && {
                  kind,
                  weekdays: weekdayOrder.filter((day) =>
                    weekdays?.includes(day),
                  ),
                }),
              },
            };
            void save({ ...calendar, holidayPrograms }, 'saved');
          }}
        >
          <h3>
            {editing.kind === 'weekend'
              ? editing.id
                ? t('Edit weekend program', '编辑周末班')
                : t('New weekend program', '新增周末班')
              : editing.id
                ? t('Edit holiday program', '编辑假期班')
                : t('New holiday program', '新增假期班')}
          </h3>
          <label className="family-field">
            {t('Name', '名称')}
            <input
              value={editing.name}
              maxLength={maxProgramNameLength}
              required
              placeholder={
                editing.kind === 'weekend'
                  ? t('e.g. Weekend program', '例如：周末班')
                  : t('e.g. Summer program', '例如：暑假班')
              }
              disabled={busy}
              onChange={(event) =>
                setEditing({ ...editing, name: event.currentTarget.value })
              }
            />
          </label>
          {editing.kind === 'weekend' && term && (
            <p className="pickup-status">
              {t(
                `Runs through the term: ${format(term.startDate)} – ${format(term.endDate)}.`,
                `按周期运行：${format(term.startDate)} – ${format(term.endDate)}。`,
              )}
            </p>
          )}
          <div className="school-program-fields">
            {editing.kind !== 'weekend' && (
              <>
                <label className="family-field">
                  {t('Start date', '开始日期')}
                  <input
                    type="date"
                    required
                    value={editing.startDate}
                    disabled={busy}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        startDate: event.currentTarget.value,
                      })
                    }
                  />
                </label>
                <label className="family-field">
                  {t('End date', '结束日期')}
                  <input
                    type="date"
                    required
                    min={editing.startDate || undefined}
                    value={editing.endDate}
                    disabled={busy}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        endDate: event.currentTarget.value,
                      })
                    }
                  />
                </label>
              </>
            )}
            <label className="family-field">
              {t('Opening time', '开园时间')}
              <input
                type="time"
                required
                step={60}
                value={editing.openingTime}
                disabled={busy}
                onChange={(event) =>
                  setEditing({
                    ...editing,
                    openingTime: event.currentTarget.value,
                  })
                }
              />
            </label>
            <label className="family-field">
              {t('Closing time', '关园时间')}
              <input
                type="time"
                required
                step={60}
                value={editing.closingTime}
                disabled={busy}
                onChange={(event) =>
                  setEditing({
                    ...editing,
                    closingTime: event.currentTarget.value,
                  })
                }
              />
            </label>
          </div>
          {editing.kind === 'weekend' && (
            <fieldset className="school-program-weekdays">
              <legend>{t('Runs on', '每周上课日')}</legend>
              {weekdayOrder.map((day) => (
                <label key={day}>
                  <input
                    type="checkbox"
                    checked={editing.weekdays?.includes(day) ?? false}
                    disabled={busy}
                    onChange={(event) => {
                      const checked = event.currentTarget.checked;
                      const current = editing.weekdays ?? [];
                      setEditing({
                        ...editing,
                        weekdays: checked
                          ? [...current, day]
                          : current.filter((value) => value !== day),
                      });
                    }}
                  />
                  {weekdayName(day)}
                </label>
              ))}
            </fieldset>
          )}
          <div className="school-settings-actions">
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? t('Saving…', '正在保存…') : t('Save program', '保存班型')}
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(undefined);
                setStatus(undefined);
              }}
            >
              {t('Cancel', '取消')}
            </button>
          </div>
        </form>
      )}
      {status &&
        status !== 'saving' &&
        status !== 'saved' &&
        status !== 'removed' &&
        status !== 'hours-saved' &&
        status !== 'hours-invalid' && <p role="alert">{problemText(status)}</p>}
      {status === 'saved' && (
        <p role="status">{t('Program saved.', '班型已保存。')}</p>
      )}
      {status === 'hours-saved' && (
        <p role="status">
          {t('Regular program hours saved.', '常规班开园时间已保存。')}
        </p>
      )}
      {status === 'removed' && (
        <p role="status">{t('Program removed.', '班型已移除。')}</p>
      )}
    </section>
  );
}
