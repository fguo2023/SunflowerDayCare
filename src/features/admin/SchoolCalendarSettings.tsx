import { Fragment, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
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
  isCalendarDay,
  isHolidayMonthDay,
  programKind,
  maxCustomHolidays,
  maxProgramNameLength,
  type CalendarProblem,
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
    weekday: 'short',
    timeZone: 'UTC',
  }),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  }),
};

/** Closure days (闭园日) for a chosen year: common holidays plus custom days. */
export function ClosureDaysSettings({
  calendar,
  today,
  onSave,
}: {
  calendar: SchoolCalendar;
  today: string;
  onSave: SaveCalendar;
}) {
  const { t, locale } = useLocale();
  const problemText = useProblemText();
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [draft, setDraft] = useState<Record<string, string>>();
  const [holidayDraft, setHolidayDraft] = useState<Record<string, string>>();
  const [holidayEditor, setHolidayEditor] = useState<{
    original?: string;
    month: string;
    day: string;
    name: string;
  }>();
  const [editingRange, setEditingRange] = useState<ClosureRange>();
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
    | 'holiday-duplicate'
  >();
  const closures = draft ?? calendar.closures;
  const customHolidays = holidayDraft ?? calendar.customHolidays ?? {};
  // Only holidays from today on are offered; ones already past are left out.
  const presets = holidayOptions(year, customHolidays).filter(
    ({ day }) => day >= today,
  );
  const standardPresets = presets.filter(({ customDate }) => !customDate);
  const recurringPresets = presets.filter(({ customDate }) => customDate);
  const knownPresets = [thisYear, thisYear + 1].flatMap((value) => [
    ...commonHolidays(value),
    ...holidayOptions(value, customHolidays),
  ]);
  const visibleClosures = Object.fromEntries(
    Object.entries(closures).filter(
      ([day]) => day >= `${thisYear}-01-01` && day <= `${thisYear + 1}-12-31`,
    ),
  );
  const custom = closureRanges(visibleClosures).filter(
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
  const busy = status === 'saving';
  const dirty = draft !== undefined || holidayDraft !== undefined;

  function change(next: Record<string, string>) {
    setDraft(next);
    setStatus(undefined);
  }

  function clearRangeEditor() {
    setEditingRange(undefined);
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

  return (
    <section
      className="panel school-settings school-calendar"
      aria-labelledby="closure-days-heading"
    >
      <h2 id="closure-days-heading">{t('Closure days', '假期（闭园日）')}</h2>
      <p className="pickup-status">
        {t(
          'The regular program is closed on these days and parents get no closing reminder. Students who still come can be added for the day in the weekend / holiday attendance list below the attendance list (from all regular and weekend students): only they show that day, teachers can check in only them, during the regular hours. With nobody added, nobody shows as absent. Winter and summer programs are set under Programs above.',
          '这些日子常规班不开园，家长也不会收到关园提醒。仍要来的学员可在出勤页下方的「周末班 / 假期班出勤名单」中按日添加（可从常规班、周末班全部学员中选）：当天只显示这些学员，教师也只能为他们签到，按常规开关园时间。没有添加学员时，没有人显示缺席。寒暑假的假期班请在上方「班型」中设定。',
        )}
      </p>
      <label className="family-field school-calendar-year">
        {t('Year', '年份')}
        <select
          value={year}
          disabled={busy}
          onChange={(event) => {
            setYear(Number(event.currentTarget.value));
            clearRangeEditor();
            setStatus(undefined);
          }}
        >
          {[thisYear, thisYear + 1].map((value) => (
            <option key={value} value={value}>
              {t(String(value), `${value} 年`)}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="school-calendar-presets" disabled={busy}>
        <legend>{t('Common holidays', '常见假日')}</legend>
        {presets.length === 0 && (
          <p className="pickup-status">
            {t(
              'The common holidays of this year are past. Choose next year above.',
              '本年的常见假日都已过去，请在上方选择下一年。',
            )}
          </p>
        )}
        {[...standardPresets, ...recurringPresets].map(
          ({ day, name, customDate }, index) => (
            <Fragment key={day}>
              {customDate && index === standardPresets.length && (
                <h3 className="school-calendar-preset-heading">
                  {t('Custom common holidays', '自定义常见假日')}
                </h3>
              )}
              <div className="school-calendar-option">
                <label className="school-calendar-check">
                  <input
                    type="checkbox"
                    disabled={!isCalendarDay(day)}
                    checked={day in closures}
                    onChange={(event) => {
                      const next = { ...closures };
                      if (event.currentTarget.checked)
                        next[day] = t(name[0], name[1]);
                      else delete next[day];
                      change(next);
                    }}
                  />
                  <span>{t(name[0], name[1])}</span>
                  <time dateTime={isCalendarDay(day) ? day : customDate}>
                    {isCalendarDay(day)
                      ? formatDay(day)
                      : t(
                          'Feb 29 (no date this year)',
                          '2月29日（本年无此日）',
                        )}
                  </time>
                </label>
                {customDate && (
                  <div className="school-calendar-option-actions">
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
                  </div>
                )}
              </div>
            </Fragment>
          ),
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
                  if (
                    monthDay !== holidayEditor.original &&
                    monthDay in customHolidays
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
          <p className="pickup-status">
            {t(
              'The date repeats each year. Select it in the holiday list for each year you intend to close.',
              '日期每年重复，在需要闭园的年份勾选该假日。',
            )}
          </p>
          {status === 'holiday-duplicate' && (
            <p role="alert">
              {t(
                'A custom holiday already uses that date. Edit the existing holiday.',
                '该日期已有自定义常见假日，请更改原有选项。',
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
        <h3>{t('Other closure days', '其他闭园日')}</h3>
        {custom.length === 0 ? (
          <p className="pickup-status">{t('None this year.', '今年暂无。')}</p>
        ) : (
          <div className="school-calendar-presets school-calendar-ranges">
            {custom.map((range) => (
              <div className="school-calendar-range" key={range.startDate}>
                <span>{range.name}</span>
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
                <div className="school-calendar-option-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setEditingRange(range);
                      setCustomStartDay(range.startDate);
                      setCustomEndDay(range.endDate);
                      setCustomName(range.name);
                      setStatus(undefined);
                      rangeStartInput.current?.focus();
                    }}
                  >
                    {t('Edit', '更改')}
                  </button>
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      change(removeRange(range));
                      if (editingRange?.startDate === range.startDate)
                        clearRangeEditor();
                    }}
                  >
                    {t('Remove', '移除')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="school-calendar-add">
          <label className="family-field">
            {t('From', '从')}
            <input
              ref={rangeStartInput}
              type="date"
              value={customStartDay}
              min={`${editingRange ? thisYear : year}-01-01`}
              max={`${editingRange ? thisYear + 1 : year}-12-31`}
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
            {t('To', '至')}
            <input
              type="date"
              value={customEndDay}
              min={customStartDay || `${year}-01-01`}
              max={`${thisYear + 1}-12-31`}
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
              if (
                (editingRange
                  ? customStartDay < `${thisYear}-01-01`
                  : !customStartDay.startsWith(`${year}-`)) ||
                customEndDay > `${thisYear + 1}-12-31`
              ) {
                setStatus('custom-invalid');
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
              change(next);
              clearRangeEditor();
            }}
          >
            {editingRange
              ? t('Confirm changes', '确认更改')
              : t('Add closure days', '添加闭园日')}
          </button>
        </div>
        {editingRange && (
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={() => {
              clearRangeEditor();
              setStatus(undefined);
            }}
          >
            {t('Cancel editing', '取消更改')}
          </button>
        )}
        {status === 'custom-invalid' && (
          <p role="alert">
            {t(
              'Enter a name and valid start and end dates. The end date cannot be before the start date.',
              '请填写名称和有效的起止日期，结束日期不能早于开始日期。',
            )}
          </p>
        )}
        {status === 'too-many-closures' && (
          <p role="alert">{problemText(status)}</p>
        )}
      </div>
      <div className="school-settings-actions">
        <button
          className="primary-button"
          type="button"
          disabled={busy || !dirty}
          onClick={async () => {
            const next = { ...calendar, closures, customHolidays };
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
              setStatus('saved');
            } catch {
              setStatus('failed');
            }
          }}
        >
          {busy
            ? t('Saving…', '正在保存…')
            : t('Save closure days', '保存闭园日')}
        </button>
        {dirty && (
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft(undefined);
              setHolidayDraft(undefined);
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
        (!holidayEditor ||
          (status !== 'custom-holiday-invalid' &&
            status !== 'too-many-custom-holidays')) &&
        status !== 'too-many-closures' &&
        status !== 'custom-invalid' && (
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
  studentCounts,
}: {
  calendar: SchoolCalendar;
  regularHours: SchoolHours;
  today: string;
  onSave: SaveCalendar;
  studentCounts: ProgramStudentCounts | 'failed' | undefined;
}) {
  const { t, locale } = useLocale();
  const problemText = useProblemText();
  const [editing, setEditing] = useState<ProgramDraft>();
  // The program waiting for the admin to confirm its removal.
  const [removing, setRemoving] = useState<string>();
  const [status, setStatus] = useState<
    CalendarProblem | 'failed' | 'saving' | 'saved' | 'removed'
  >();
  const busy = status === 'saving';
  // Days each program actually runs, after holidays take over weekends.
  const runDays = Object.entries(holidayDays(calendar.holidayPrograms));
  const daysOf = (id: string) => runDays.filter(([, owner]) => owner === id);
  const programs = Object.entries(calendar.holidayPrograms).sort(
    ([, a], [, b]) => a.startDate.localeCompare(b.startDate),
  );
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
      <h2 id="programs-heading">{t('Programs', '班型')}</h2>
      <p className="pickup-status">
        {t(
          'Each day follows one program. A weekend program runs on the chosen weekdays between its dates; a holiday program runs every day between its dates. On those days their hours decide check-in, absence, the closing reminder and when the day can be saved, and only the students on that day’s list are expected. Other days follow the regular program.',
          '每天只按一个班型运行。周末班在起止日期内的指定星期几运行；假期班在起止日期内每天运行。这些日子的签到时间、缺席判断、关园提醒和保存时间都按该班型的时间，且只有加入当天名单的学生才算应到。其余日子按常规班。',
        )}
      </p>
      <ul className="school-program-list">
        <li className="school-program" data-kind="regular">
          <div>
            <p className="school-program-name">
              {t('Regular program', '常规班')}
              <span className="school-program-kind">
                {t('Regular', '常规')}
              </span>
            </p>
            <p className="pickup-status">
              {validSchoolHours(regularHours)
                ? `${regularHours.openingTime}–${regularHours.closingTime} PT · ${t('all other days', '其余日子')}`
                : t(
                    'Set the school hours above first.',
                    '请先在上方设定开关园时间。',
                  )}
            </p>
          </div>
        </li>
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
                  {format(program.startDate)} – {format(program.endDate)} ·{' '}
                  {kind === 'weekend' &&
                    `${weekdayOrder
                      .filter((day) => program.weekdays?.includes(day))
                      .map(weekdayName)
                      .join('、')} · `}
                  {program.openingTime}–{program.closingTime} PT ·{' '}
                  {t(`${daysOf(id).length} days`, `${daysOf(id).length} 天`)}
                </p>
              </div>
              <div className="board-links">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEditing({ ...program, id });
                    setRemoving(undefined);
                    setStatus(undefined);
                  }}
                >
                  {t('Edit', '编辑')}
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
                  {t('Remove', '删除')}
                </button>
              </div>
              {removing === id && (
                <div className="school-program-remove">
                  {studentCounts === 'failed' ? (
                    <p role="alert">
                      {t(
                        'Could not check the students in this program, so it cannot be removed now. Reload and try again.',
                        '无法核对该班型的学员，暂时不能删除。请刷新后重试。',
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
                            `还有 ${enrolled} 名当前学员报读周末班。只有该班型的学员都已停用或毕业才能删除：请先将他们停用或设为毕业，或在「学生名册 → 更改班型」中取消周末班。`,
                          )
                        : t(
                            `${enrolled} current student${enrolled === 1 ? ' comes' : 's come'} to holiday programs only. A program can be removed only when all its students are inactive or graduated: deactivate or graduate them first, or change their program.`,
                            `还有 ${enrolled} 名当前学员仅上假期班。只有该班型的学员都已停用或毕业才能删除：请先将他们停用或设为毕业，或在「学生名册 → 更改班型」中改为其他班型。`,
                          )}
                    </p>
                  ) : (
                    <p role="alert">
                      {t(
                        `Remove “${program.name}”? Its dates will follow the regular program. This cannot be undone.`,
                        `确定删除「${program.name}」吗？删除后这些日期将按常规班运行，此操作无法撤销。`,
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
                        {t('Remove program', '确认删除')}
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
      {!editing ? (
        <div className="board-links">
          {(['weekend', 'holiday'] as const).map((kind) => (
            <button
              key={kind}
              className="secondary-button"
              type="button"
              disabled={busy || !validSchoolHours(regularHours)}
              onClick={() => {
                setEditing({
                  ...blankProgram,
                  openingTime: regularHours.openingTime,
                  closingTime: regularHours.closingTime,
                  ...(kind === 'weekend' && {
                    kind,
                    weekdays: [...defaultWeekendDays],
                  }),
                });
                setStatus(undefined);
              }}
            >
              {kind === 'weekend'
                ? t('Add weekend program', '添加周末班')
                : t('Add holiday program', '添加假期班')}
            </button>
          ))}
        </div>
      ) : (
        <form
          className="school-program-form"
          onSubmit={(event) => {
            event.preventDefault();
            const { id, kind, weekdays, ...program } = editing;
            const holidayPrograms = {
              ...calendar.holidayPrograms,
              [id ?? `p${Date.now().toString(36)}`]: {
                ...program,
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
          <div className="school-program-fields">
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
                  setEditing({ ...editing, endDate: event.currentTarget.value })
                }
              />
            </label>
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
        status !== 'removed' && <p role="alert">{problemText(status)}</p>}
      {status === 'saved' && (
        <p role="status">{t('Program saved.', '班型已保存。')}</p>
      )}
      {status === 'removed' && (
        <p role="status">{t('Program removed.', '班型已删除。')}</p>
      )}
    </section>
  );
}
