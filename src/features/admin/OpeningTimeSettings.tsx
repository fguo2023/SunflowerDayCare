import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { isValidOpeningTime } from './openingTime';

export function OpeningTimeSettings({
  openingTime,
  onSave,
  serverBacked = false,
}: {
  openingTime: string;
  onSave: (time: string) => void | Promise<void>;
  serverBacked?: boolean;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<
    'saving' | 'saved' | 'invalid' | 'failed' | null
  >(null);
  const value = draft ?? openingTime;

  return (
    <section
      className="panel school-settings"
      aria-labelledby="opening-time-heading"
    >
      <h2 id="opening-time-heading">{t('Opening time', '开园时间')}</h2>
      <p className="pickup-status" id="opening-time-help">
        {t(
          'The same time applies every day in Los Angeles time. This setting does not yet restrict check-in.',
          '每天使用同一时间，按洛杉矶时间计算。目前此设置不会限制签到。',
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
      <form
        className="school-settings"
        onSubmit={async (event) => {
          event.preventDefault();
          if (feedback === 'saving') return;
          if (!isValidOpeningTime(value)) {
            setFeedback('invalid');
            return;
          }
          setFeedback('saving');
          try {
            await onSave(value);
            setDraft(null);
            setFeedback('saved');
          } catch {
            setFeedback('failed');
          }
        }}
      >
        <label className="family-field">
          {t('Daily opening time', '每天开园时间')}
          <input
            type="time"
            required
            value={value}
            aria-describedby="opening-time-help"
            aria-invalid={feedback === 'invalid'}
            onChange={(event) => {
              setDraft(event.currentTarget.value);
              setFeedback(null);
            }}
          />
        </label>
        {feedback === 'invalid' && (
          <p role="alert">{t('Enter a valid time.', '请输入有效时间。')}</p>
        )}
        {feedback === 'failed' && (
          <p role="alert">
            {t(
              'Could not save the opening time. Try again.',
              '无法保存开园时间，请重试。',
            )}
          </p>
        )}
        {feedback === 'saved' && (
          <p role="status">{t('Opening time saved.', '开园时间已保存。')}</p>
        )}
        <button
          className="primary-button"
          type="submit"
          disabled={feedback === 'saving'}
        >
          {feedback === 'saving'
            ? t('Saving…', '正在保存…')
            : t('Save opening time', '保存开园时间')}
        </button>
      </form>
    </section>
  );
}
