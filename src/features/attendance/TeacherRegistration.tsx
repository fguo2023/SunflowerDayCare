import { useState } from 'react';
import { useLocale } from '../../app/locale';

export function TeacherRegistration({
  onRegister,
}: {
  onRegister: (name: string) => void;
}) {
  const { t } = useLocale();
  const [missingName, setMissingName] = useState(false);

  return (
    <form
      className="panel teacher-registration"
      aria-labelledby="teacher-registration-heading"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const name = String(new FormData(form).get('teacherName') ?? '').trim();
        if (!name) {
          setMissingName(true);
          form.querySelector('input')?.focus();
          return;
        }
        onRegister(name);
      }}
    >
      <h2 id="teacher-registration-heading">
        {t('Enter your name to continue', '填写姓名后继续')}
      </h2>
      <p className="pickup-status">
        {t('Use a sample name in this preview.', '请在预览中使用示例姓名。')}
      </p>
      <label className="family-field">
        {t('Teacher name', '教师姓名')}
        <input
          name="teacherName"
          maxLength={100}
          autoComplete="off"
          required
          aria-invalid={missingName}
          onChange={() => setMissingName(false)}
        />
      </label>
      {missingName && (
        <p role="alert">{t('Enter your name.', '请输入姓名。')}</p>
      )}
      <button className="primary-button" type="submit">
        {t('Continue to attendance', '进入出勤')}
      </button>
    </form>
  );
}
