import { useState } from 'react';
import { useLocale } from '../../app/locale';

export function SchoolSettings({
  address,
  onSave,
  serverBacked = false,
}: {
  address: string;
  onSave: (address: string) => void | Promise<void>;
  serverBacked?: boolean;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState(address);
  const [feedback, setFeedback] = useState<
    'saved' | 'empty' | 'saving' | 'failed' | null
  >(null);

  return (
    <section
      className="panel school-settings"
      id="school-settings"
      aria-labelledby="school-settings-heading"
    >
      <h2 id="school-settings-heading">{t('School settings', '园所设置')}</h2>
      <form
        className="school-settings"
        onSubmit={async (event) => {
          event.preventDefault();
          if (feedback === 'saving') return;
          const nextAddress = draft.trim();
          if (!nextAddress) {
            setFeedback('empty');
            return;
          }

          setFeedback('saving');
          try {
            await onSave(nextAddress);
            setDraft(nextAddress);
            setFeedback('saved');
          } catch {
            setFeedback('failed');
          }
        }}
      >
        <label className="school-address-label" htmlFor="school-address">
          {t('Daycare pickup address', '园所接领地址')}
        </label>
        <p className="pickup-status" id="school-address-help">
          {serverBacked
            ? t(
                'The saved address is visible to authorized parents in this local emulator.',
                '保存的地址会显示给本机模拟器中获授权的家长。',
              )
            : t(
                'Enter a sample address for the parent pickup view in this demo tab.',
                '填写示例地址后，当前演示标签页的家长端会显示该地址。',
              )}
        </p>
        <textarea
          id="school-address"
          name="schoolAddress"
          rows={3}
          maxLength={300}
          required
          value={draft}
          aria-describedby="school-address-help"
          aria-invalid={feedback === 'empty'}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setFeedback(null);
          }}
        />
        {feedback === 'empty' && (
          <p role="alert">{t('Enter a pickup address.', '请输入接领地址。')}</p>
        )}
        {feedback === 'saved' && (
          <p role="status">
            {serverBacked
              ? t('Pickup address saved.', '接领地址已保存。')
              : t(
                  'Pickup address saved for this demo tab.',
                  '接领地址已保存到当前演示标签页。',
                )}
          </p>
        )}
        {feedback === 'failed' && (
          <p role="alert">
            {t(
              'Could not save the address. Try again.',
              '无法保存地址，请重试。',
            )}
          </p>
        )}
        <button
          className="primary-button"
          type="submit"
          disabled={feedback === 'saving'}
        >
          {t('Save address', '保存地址')}
        </button>
      </form>
    </section>
  );
}
