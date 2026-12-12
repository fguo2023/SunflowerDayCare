import { useState } from 'react';
import { useLocale } from '../../app/locale';

export type ParentProfileDetails = {
  name: string;
  email: string;
};

export function ParentProfileForm({
  profile,
  onSave,
  onCancel,
}: {
  profile: ParentProfileDetails;
  onSave: (profile: ParentProfileDetails) => void;
  onCancel?: () => void;
}) {
  const { t } = useLocale();
  const [status, setStatus] = useState<'missing-name' | 'saved'>();

  return (
    <form
      className="family-form"
      onChange={() => setStatus(undefined)}
      onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const name = String(fields.get('name') ?? '').trim();
        if (!name) {
          setStatus('missing-name');
          return;
        }
        onSave({ name, email: String(fields.get('email') ?? '').trim() });
        setStatus('saved');
      }}
    >
      <label className="family-field">
        {t('Name (required)', '姓名（必填）')}
        <input
          name="name"
          autoComplete="name"
          maxLength={100}
          required
          defaultValue={profile.name}
        />
      </label>
      <label className="family-field">
        {t('Email address (optional)', '电子邮箱（选填）')}
        <input
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          defaultValue={profile.email}
        />
      </label>
      <div className="board-links">
        <button className="primary-button" type="submit">
          {t('Save profile', '保存资料')}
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
          {t('Profile saved for this preview.', '资料已保存到本次预览。')}
        </p>
      )}
    </form>
  );
}
