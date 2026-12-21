import { useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import { maxSchoolNameLength, validSchoolName } from './schoolName';

export function SchoolNameSettings({
  name,
  onSave,
  onDelete,
  deleteConfirmation,
}: {
  name: string;
  onSave: (name: string) => Promise<void>;
  onDelete?: () => void;
  deleteConfirmation?: ReactNode;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState<string>();
  const [feedback, setFeedback] = useState<
    'saving' | 'saved' | 'invalid' | 'failed'
  >();
  const editing = draft !== undefined || !name;
  const value = draft ?? name;

  return (
    <section
      className="panel school-settings"
      aria-labelledby="school-name-heading"
    >
      <h2 id="school-name-heading">
        {name ? t('School name', '园所名称') : t('Add school', '添加园所')}
      </h2>
      {!name && (
        <p className="pickup-status">
          {t(
            'Add the school first. Its name will appear in the school selector. Choose it to open attendance and the other management pages.',
            '请先添加园所。保存后名称会出现在园所选择框中，选择园所即可打开出勤等管理页面。',
          )}
        </p>
      )}
      {!editing ? (
        <div className="school-name-summary">
          <p>{name}</p>
          <div className="school-name-actions">
            <button
              className="secondary-button"
              type="button"
              disabled={Boolean(deleteConfirmation)}
              onClick={() => {
                setDraft(name);
                setFeedback(undefined);
              }}
            >
              {t('Edit name', '编辑名称')}
            </button>
            {onDelete && (
              <button
                className="secondary-button delete-school-open"
                type="button"
                aria-expanded={Boolean(deleteConfirmation)}
                disabled={Boolean(deleteConfirmation)}
                onClick={onDelete}
              >
                {t('Delete school', '删除园所')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <form
          className="school-name-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (feedback === 'saving') return;
            if (!validSchoolName(value.trim())) {
              setFeedback('invalid');
              return;
            }
            setFeedback('saving');
            try {
              await onSave(value.trim());
              setDraft(undefined);
              setFeedback('saved');
            } catch {
              setFeedback('failed');
            }
          }}
        >
          <label className="family-field">
            {t('School name', '园所名称')}
            <input
              value={value}
              maxLength={maxSchoolNameLength}
              required
              autoComplete="organization"
              aria-invalid={feedback === 'invalid'}
              disabled={feedback === 'saving'}
              onChange={(event) => {
                setDraft(event.currentTarget.value);
                setFeedback(undefined);
              }}
            />
          </label>
          {feedback === 'invalid' && (
            <p role="alert">
              {t(
                `Enter a name of at most ${maxSchoolNameLength} characters.`,
                `请输入园所名称，最多 ${maxSchoolNameLength} 个字符。`,
              )}
            </p>
          )}
          {feedback === 'failed' && (
            <p role="alert">
              {t(
                'Could not save the name. Try again.',
                '无法保存名称，请重试。',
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
                : name
                  ? t('Save name', '保存名称')
                  : t('Add school', '添加园所')}
            </button>
            {name && (
              <button
                className="secondary-button"
                type="button"
                disabled={feedback === 'saving'}
                onClick={() => {
                  setDraft(undefined);
                  setFeedback(undefined);
                }}
              >
                {t('Cancel', '取消')}
              </button>
            )}
          </div>
        </form>
      )}
      {deleteConfirmation}
      {feedback === 'saved' && (
        <p role="status">{t('School name saved.', '园所名称已保存。')}</p>
      )}
    </section>
  );
}
