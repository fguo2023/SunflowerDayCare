import { useState } from 'react';
import { formatClockTime, type ClockFormat } from '../../app/clockFormat';
import { useLocale } from '../../app/locale';
import { validSchoolHours, type SchoolHours } from './openingTime';

type TimeParts = { hour: string; minute: string };
type HoursDraft = { openingTime: TimeParts; closingTime: TimeParts };

function splitTime(time: string): TimeParts {
  const [hour = '', minute = ''] = time.split(':');
  return { hour, minute };
}

function formatSchoolTime(time: string, format: ClockFormat) {
  const { hour, minute } = splitTime(time);
  return formatClockTime(
    Date.UTC(2000, 0, 1, Number(hour), Number(minute)),
    format,
    { timeZone: 'UTC' },
  );
}

function SchoolTimeFields({
  label,
  value,
  invalid,
  disabled,
  autoFocus = false,
  onChange,
}: {
  label: string;
  value: TimeParts;
  invalid: boolean;
  disabled: boolean;
  autoFocus?: boolean;
  onChange: (value: TimeParts) => void;
}) {
  const { t, clockFormat } = useLocale();
  return (
    <fieldset className="school-hours-field" disabled={disabled}>
      <legend>{label}</legend>
      <div className="school-hours-parts">
        <label className="family-field">
          {t('Hour', '小时')}
          <select
            required
            autoFocus={autoFocus}
            aria-label={`${label} - ${t('Hour', '小时')}`}
            aria-describedby="opening-time-help"
            aria-invalid={invalid}
            value={value.hour}
            onChange={(event) =>
              onChange({ ...value, hour: event.currentTarget.value })
            }
          >
            <option value="">{t('Select', '请选择')}</option>
            {Array.from({ length: 24 }, (_, hour) => (
              <option key={hour} value={String(hour).padStart(2, '0')}>
                {clockFormat === '24h'
                  ? String(hour).padStart(2, '0')
                  : `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`}
              </option>
            ))}
          </select>
        </label>
        <label className="family-field">
          {t('Minute', '分钟')}
          <select
            required
            aria-label={`${label} - ${t('Minute', '分钟')}`}
            aria-describedby="opening-time-help"
            aria-invalid={invalid}
            value={value.minute}
            onChange={(event) =>
              onChange({ ...value, minute: event.currentTarget.value })
            }
          >
            <option value="">{t('Select', '请选择')}</option>
            {Array.from({ length: 60 }, (_, minute) => {
              const text = String(minute).padStart(2, '0');
              return (
                <option key={text} value={text}>
                  {text}
                </option>
              );
            })}
          </select>
        </label>
      </div>
    </fieldset>
  );
}

export function OpeningTimeSettings({
  hours,
  onSave,
  serverBacked = false,
}: {
  hours: SchoolHours;
  onSave: (hours: SchoolHours) => void | Promise<void>;
  serverBacked?: boolean;
}) {
  const { t, clockFormat } = useLocale();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<HoursDraft | null>(null);
  const [feedback, setFeedback] = useState<
    'saving' | 'saved' | 'invalid' | 'failed' | null
  >(null);
  const value = draft ?? {
    openingTime: splitTime(hours.openingTime),
    closingTime: splitTime(hours.closingTime),
  };
  const hasHours = validSchoolHours(hours);

  return (
    <section
      className="panel school-settings"
      aria-labelledby="opening-time-heading"
    >
      <h2 id="opening-time-heading">
        {t('Regular program hours', '常规班开关园时间')}
      </h2>
      <p className="pickup-status" id="opening-time-help">
        {t(
          'Daily Los Angeles time for the regular program. Teachers can check in from opening until closing; administrators and check-outs are not restricted. Both times must be set. Holiday programs use their own hours.',
          '常规班每天的洛杉矶时间。教师只能在开园后至关园前签到；管理员和签退不受限制。须设置两个时间。假期班按各自的时间。',
        )}
      </p>
      {!serverBacked && (
        <p className="pickup-status">
          {t(
            'This preview saves the time only in this tab.',
            '此预览仅在当前标签页保存时间。',
          )}
        </p>
      )}
      {hasHours && (
        <div className="school-hours-summary">
          <p>
            {t('Daily opening time', '每天开园时间')}:{' '}
            <strong>
              <time dateTime={hours.openingTime}>
                {formatSchoolTime(hours.openingTime, clockFormat)}
              </time>
            </strong>
          </p>
          <p>
            {t('Daily closing time', '每天关园时间')}:{' '}
            <strong>
              <time dateTime={hours.closingTime}>
                {formatSchoolTime(hours.closingTime, clockFormat)}
              </time>
            </strong>
          </p>
        </div>
      )}
      {(!hasHours || editing) && (
        <form
          className="school-settings"
          onSubmit={async (event) => {
            event.preventDefault();
            if (feedback === 'saving') return;
            const next = {
              openingTime: `${value.openingTime.hour}:${value.openingTime.minute}`,
              closingTime: `${value.closingTime.hour}:${value.closingTime.minute}`,
            };
            if (!validSchoolHours(next)) {
              setFeedback('invalid');
              return;
            }
            setFeedback('saving');
            try {
              await onSave(next);
              setDraft(null);
              setEditing(false);
              setFeedback('saved');
            } catch {
              setFeedback('failed');
            }
          }}
        >
          <SchoolTimeFields
            label={t('Daily opening time', '每天开园时间')}
            value={value.openingTime}
            invalid={feedback === 'invalid'}
            disabled={feedback === 'saving'}
            autoFocus={hasHours && editing}
            onChange={(time) => {
              setDraft({ ...value, openingTime: time });
              setFeedback(null);
            }}
          />
          <SchoolTimeFields
            label={t('Daily closing time', '每天关园时间')}
            value={value.closingTime}
            invalid={feedback === 'invalid'}
            disabled={feedback === 'saving'}
            onChange={(time) => {
              setDraft({ ...value, closingTime: time });
              setFeedback(null);
            }}
          />
          {feedback === 'invalid' && (
            <p role="alert">
              {t(
                'Closing must be later than opening on the same day.',
                '关园时间必须晚于同一天的开园时间。',
              )}
            </p>
          )}
          {feedback === 'failed' && (
            <p role="alert">
              {t(
                'Could not save school hours. Try again.',
                '无法保存开关园时间，请重试。',
              )}
            </p>
          )}
          <div className="school-settings-actions">
            <button
              className="primary-button"
              type="submit"
              disabled={feedback === 'saving'}
            >
              {feedback === 'saving'
                ? t('Saving…', '正在保存…')
                : t('Save school hours', '保存开关园时间')}
            </button>
            {hasHours && (
              <button
                className="secondary-button"
                type="button"
                disabled={feedback === 'saving'}
                onClick={() => {
                  setEditing(false);
                  setDraft(null);
                  setFeedback(null);
                }}
              >
                {t('Cancel', '取消')}
              </button>
            )}
          </div>
        </form>
      )}
      {hasHours && !editing && (
        <button
          className="secondary-button"
          type="button"
          onClick={() => {
            setEditing(true);
            setFeedback(null);
          }}
        >
          {t('Change school hours', '更改开关园时间')}
        </button>
      )}
      {feedback === 'saved' && (
        <p role="status">{t('School hours saved.', '开关园时间已保存。')}</p>
      )}
    </section>
  );
}
