import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { validSchoolHours, type SchoolHours } from './openingTime';
import {
  calendarProblem,
  commonHolidays,
  defaultWeekendDays,
  holidayDays,
  isCalendarDay,
  programKind,
  maxProgramNameLength,
  type CalendarProblem,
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
  const [customDay, setCustomDay] = useState('');
  const [customName, setCustomName] = useState('');
  const [status, setStatus] = useState<
    CalendarProblem | 'failed' | 'saving' | 'saved' | 'custom-invalid'
  >();
  const closures = draft ?? calendar.closures;
  const presets = commonHolidays(year);
  const presetDays = new Set<string>(presets.map(({ day }) => day));
  const custom = Object.entries(closures)
    .filter(([day]) => day.startsWith(`${year}-`) && !presetDays.has(day))
    .sort(([a], [b]) => a.localeCompare(b));
  const busy = status === 'saving';

  function change(next: Record<string, string>) {
    setDraft(next);
    setStatus(undefined);
  }

  return (
    <section
      className="panel school-settings school-calendar"
      aria-labelledby="closure-days-heading"
    >
      <h2 id="closure-days-heading">{t('Closure days', '假期（闭园日）')}</h2>
      <p className="pickup-status">
        {t(
          'The school is closed on these days: nobody shows as absent, teachers cannot check in, and parents get no closing reminder. Winter and summer programs are set under Programs above.',
          '这些日子不开园：学员不显示缺席，教师不能签到，家长也不会收到关园提醒。寒暑假的假期班请在上方「班型」中设定。',
        )}
      </p>
      <label className="family-field school-calendar-year">
        {t('Year', '年份')}
        <select
          value={year}
          disabled={busy}
          onChange={(event) => setYear(Number(event.currentTarget.value))}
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
        {presets.map(({ day, name }) => (
          <label key={day} className="school-calendar-check">
            <input
              type="checkbox"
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
            <time dateTime={day}>
              {dayFormats[locale].format(new Date(`${day}T00:00:00Z`))}
            </time>
          </label>
        ))}
      </fieldset>
      <div className="school-calendar-custom">
        <h3>{t('Other closure days', '其他闭园日')}</h3>
        {custom.length === 0 ? (
          <p className="pickup-status">{t('None this year.', '今年暂无。')}</p>
        ) : (
          <ul className="school-calendar-list">
            {custom.map(([day, name]) => (
              <li key={day}>
                <time dateTime={day}>
                  {dayFormats[locale].format(new Date(`${day}T00:00:00Z`))}
                </time>
                <span>{name}</span>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const next = { ...closures };
                    delete next[day];
                    change(next);
                  }}
                >
                  {t('Remove', '移除')}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="school-calendar-add">
          <label className="family-field">
            {t('Date', '日期')}
            <input
              type="date"
              value={customDay}
              min={`${year}-01-01`}
              max={`${year}-12-31`}
              disabled={busy}
              onChange={(event) => setCustomDay(event.currentTarget.value)}
            />
          </label>
          <label className="family-field">
            {t('Name', '名称')}
            <input
              value={customName}
              maxLength={maxProgramNameLength}
              placeholder={t('e.g. Staff training', '例如：教师培训')}
              disabled={busy}
              onChange={(event) => setCustomName(event.currentTarget.value)}
            />
          </label>
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => {
              const name = customName.trim();
              if (!isCalendarDay(customDay) || !name) {
                setStatus('custom-invalid');
                return;
              }
              change({ ...closures, [customDay]: name });
              setCustomDay('');
              setCustomName('');
            }}
          >
            {t('Add closure day', '添加闭园日')}
          </button>
        </div>
        {status === 'custom-invalid' && (
          <p role="alert">
            {t('Choose a date and enter a name.', '请选择日期并填写名称。')}
          </p>
        )}
      </div>
      <div className="school-settings-actions">
        <button
          className="primary-button"
          type="button"
          disabled={busy || draft === undefined}
          onClick={async () => {
            const next = { ...calendar, closures };
            const problem = calendarProblem(next);
            if (problem) {
              setStatus(problem);
              return;
            }
            setStatus('saving');
            try {
              await onSave(next);
              setDraft(undefined);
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
        {draft !== undefined && (
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft(undefined);
              setStatus(undefined);
            }}
          >
            {t('Discard changes', '放弃修改')}
          </button>
        )}
      </div>
      {draft !== undefined && !status && (
        <p className="pickup-status" role="status">
          {t('Changes are not saved yet.', '修改尚未保存。')}
        </p>
      )}
      {status &&
        status !== 'saving' &&
        status !== 'saved' &&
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

/** Programs (班型): the regular program and any holiday programs. */
export function ProgramSettings({
  calendar,
  regularHours,
  today,
  onSave,
}: {
  calendar: SchoolCalendar;
  regularHours: SchoolHours;
  today: string;
  onSave: SaveCalendar;
}) {
  const { t, locale } = useLocale();
  const problemText = useProblemText();
  const [editing, setEditing] = useState<ProgramDraft>();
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
                    setStatus(undefined);
                  }}
                >
                  {t('Edit', '编辑')}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const holidayPrograms = { ...calendar.holidayPrograms };
                    delete holidayPrograms[id];
                    void save({ ...calendar, holidayPrograms }, 'removed');
                  }}
                >
                  {t('Remove', '删除')}
                </button>
              </div>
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
