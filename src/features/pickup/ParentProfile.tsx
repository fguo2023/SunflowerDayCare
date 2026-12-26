import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { PhoneInput } from './PhoneInput';

export type ParentProfileDetails = {
  name: string;
  email: string;
  phone?: string;
};

export function ParentProfileForm({
  profile,
  onSave,
  onCancel,
  onSaved,
  serverBacked = false,
}: {
  profile: ParentProfileDetails;
  onSave: (profile: ParentProfileDetails) => void | Promise<void>;
  onCancel?: () => void;
  /** Called once the save is confirmed; the page closes the profile. */
  onSaved?: () => void;
  serverBacked?: boolean;
}) {
  const { t } = useLocale();
  const [status, setStatus] = useState<
    'missing-name' | 'saving' | 'saved' | 'failed'
  >();

  return (
    <form
      className="family-form"
      onChange={() => setStatus(undefined)}
      onSubmit={async (event) => {
        event.preventDefault();
        if (status === 'saving') return;
        const fields = new FormData(event.currentTarget);
        const name = String(fields.get('name') ?? '').trim();
        if (!name) {
          setStatus('missing-name');
          return;
        }
        setStatus('saving');
        try {
          await onSave({
            name,
            email: String(fields.get('email') ?? '').trim(),
            phone: String(fields.get('phone') ?? '').trim(),
          });
          setStatus('saved');
          onSaved?.();
        } catch {
          setStatus('failed');
        }
      }}
    >
      <label className="family-field">
        {t('Name (required)', '姓名（必填）')}
        <input
          name="name"
          autoComplete="name"
          maxLength={100}
          required
          disabled={status === 'saving'}
          defaultValue={profile.name}
        />
      </label>
      <label className="family-field">
        {/* Optional, as at registration (owner, 2026-12-25). */}
        {t('Phone number (optional)', '联系电话（选填）')}
        <PhoneInput
          disabled={status === 'saving'}
          defaultValue={profile.phone}
        />
      </label>
      <label className="family-field">
        {serverBacked
          ? t('Contact email (optional)', '联系邮箱（选填）')
          : t('Email address (optional)', '电子邮箱（选填）')}
        <input
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          disabled={status === 'saving'}
          defaultValue={profile.email}
        />
      </label>
      <div className="board-links">
        <button
          className="primary-button"
          type="submit"
          disabled={status === 'saving'}
        >
          {status === 'saving'
            ? t('Saving…', '正在保存…')
            : t('Save profile', '保存资料')}
        </button>
        {onCancel && (
          <button className="secondary-button" type="button" onClick={onCancel}>
            {t('Close profile', '关闭资料')}
          </button>
        )}
      </div>
      {status === 'missing-name' && (
        <p className="pickup-status" role="alert">
          {t('Enter your name.', '请输入姓名。')}
        </p>
      )}
      {status === 'saved' && (
        <p className="pickup-status" role="status">
          {serverBacked
            ? t('Profile saved.', '资料已保存。')
            : t('Profile saved for this preview.', '资料已保存到本次预览。')}
        </p>
      )}
      {status === 'failed' && (
        <p className="pickup-status" role="alert">
          {t(
            'Could not save your profile. Please try again.',
            '无法保存资料，请重试。',
          )}
        </p>
      )}
    </form>
  );
}
