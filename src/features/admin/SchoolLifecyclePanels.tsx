import { useState } from 'react';
import { doc, type Firestore } from 'firebase/firestore';
import { useLocale } from '../../app/locale';
import { validSchoolHours } from './openingTime';
import { saveSchoolPickupLocation } from './schoolAddress';
import { maxSchoolNameLength, validSchoolName } from './schoolName';
import { saveOpeningTime } from './schoolOpeningTime';
import {
  createSchool,
  deleteSchool,
  maxSchoolsPerAccount,
  SchoolLimitError,
  type DeleteProgress,
} from './schools';

/**
 * Add school: the name is required; the address and the regular hours can be
 * filled in now or later in School settings.
 */
export function AddSchoolPanel({
  db,
  uid,
  email,
  from,
  onCreated,
}: {
  db: Firestore;
  uid: string;
  email: string;
  /** A school this administrator already runs; undefined when there is none. */
  from?: string;
  onCreated: (schoolId: string) => void;
}) {
  const { t } = useLocale();
  const [status, setStatus] = useState<
    'saving' | 'invalid' | 'hours' | 'limit' | 'failed'
  >();
  const busy = status === 'saving';

  if (!from) {
    return (
      <section className="panel school-settings">
        <h2>{t('Add school', '添加园所')}</h2>
        <p className="pickup-status">
          {t(
            'Your first school is opened by the project owner. Once you administer a school, you can add more here.',
            '第一个园所由项目所有者开通。您成为某个园所的管理员后，即可在这里添加更多园所。',
          )}
        </p>
      </section>
    );
  }

  return (
    <section
      className="panel school-settings add-school"
      aria-labelledby="add-school-heading"
    >
      <h2 id="add-school-heading">{t('Add school', '添加园所')}</h2>
      <p className="pickup-status">
        {t(
          'Each school is separate, with its own teachers, students, parents and TV display. Only the name is required; the address and hours can be added later in School settings.',
          '每个园所独立，教师、学员、家长和显示屏都分开。只有名称必填，地址和开关园时间之后可在园所设置中补充。',
        )}
      </p>
      <form
        className="family-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const fields = new FormData(event.currentTarget);
          const name = String(fields.get('name') ?? '').trim();
          const address = String(fields.get('address') ?? '').trim();
          const openingTime = String(fields.get('openingTime') ?? '');
          const closingTime = String(fields.get('closingTime') ?? '');
          if (!validSchoolName(name)) {
            setStatus('invalid');
            return;
          }
          const hours = { openingTime, closingTime };
          const withHours = Boolean(openingTime || closingTime);
          if (withHours && !validSchoolHours(hours)) {
            setStatus('hours');
            return;
          }
          setStatus('saving');
          let school;
          try {
            school = await createSchool(db, uid, from, name, email);
          } catch (error) {
            setStatus(error instanceof SchoolLimitError ? 'limit' : 'failed');
            return;
          }
          // The school exists now; anything optional that does not save can
          // be filled in again in School settings.
          try {
            if (address)
              await saveSchoolPickupLocation(school, uid, { address });
            if (withHours) await saveOpeningTime(school, uid, hours);
          } finally {
            onCreated(school.id);
          }
        }}
      >
        <label className="family-field">
          {t('School name (required)', '园所名称（必填）')}
          <input
            name="name"
            maxLength={maxSchoolNameLength}
            required
            autoComplete="organization"
            aria-invalid={status === 'invalid'}
            disabled={busy}
          />
        </label>
        <label className="family-field">
          {t('Address (optional)', '地址（选填）')}
          <input
            name="address"
            maxLength={300}
            autoComplete="street-address"
            disabled={busy}
          />
        </label>
        <div className="add-school-hours">
          <label className="family-field">
            {t('Opening time (optional)', '开园时间（选填）')}
            <input
              name="openingTime"
              type="time"
              aria-invalid={status === 'hours'}
              disabled={busy}
            />
          </label>
          <label className="family-field">
            {t('Closing time (optional)', '关园时间（选填）')}
            <input
              name="closingTime"
              type="time"
              aria-invalid={status === 'hours'}
              disabled={busy}
            />
          </label>
        </div>
        <button className="primary-button" type="submit" disabled={busy}>
          {busy ? t('Adding…', '正在添加…') : t('Add school', '添加园所')}
        </button>
        {status === 'invalid' && (
          <p role="alert">
            {t(
              `Enter a name of at most ${maxSchoolNameLength} characters.`,
              `请输入园所名称，最多 ${maxSchoolNameLength} 个字符。`,
            )}
          </p>
        )}
        {status === 'hours' && (
          <p role="alert">
            {t(
              'Enter both times, closing after opening, or leave both empty.',
              '请同时填写开园和关园时间（关园须晚于开园），或都不填。',
            )}
          </p>
        )}
        {status === 'limit' && (
          <p role="alert">
            {t(
              `An account can add at most ${maxSchoolsPerAccount} schools. Ask the project owner for more.`,
              `每个账号最多添加 ${maxSchoolsPerAccount} 个园所，如需更多请联系项目所有者。`,
            )}
          </p>
        )}
        {status === 'failed' && (
          <p role="alert">
            {t(
              'Could not add the school. Nothing was saved; check the connection and try again.',
              '无法添加园所，未保存任何内容，请检查网络后重试。',
            )}
          </p>
        )}
      </form>
    </section>
  );
}

/**
 * Delete school, beside the school name. The administrator must type
 * the school's name. The school closes for everyone first; then all of its
 * data is deleted for good.
 */
export function DeleteSchoolPanel({
  db,
  uid,
  schoolId,
  name,
  unfinished = false,
  onCancel,
  onDeleted,
}: {
  db: Firestore;
  uid: string;
  schoolId: string;
  name: string;
  /** A deletion was started earlier and did not finish. */
  unfinished?: boolean;
  onCancel?: () => void;
  onDeleted: () => void;
}) {
  const { t } = useLocale();
  const [typed, setTyped] = useState('');
  const [progress, setProgress] = useState<DeleteProgress>();
  const [failed, setFailed] = useState(false);
  const running = progress !== undefined && !failed;
  const confirmed = unfinished || typed.trim() === name.trim();

  return (
    <section
      className={
        unfinished
          ? 'panel school-settings delete-school'
          : 'delete-school-inline'
      }
      aria-labelledby="delete-school-heading"
    >
      {unfinished ? (
        <h2 id="delete-school-heading">{t('Delete school', '删除园所')}</h2>
      ) : (
        <h3 id="delete-school-heading">{t('Delete school', '删除园所')}</h3>
      )}
      {unfinished && (
        <p role="alert">
          {t(
            'This school is closed and its deletion did not finish. Continue to delete what is left.',
            '该园所已关闭，但删除未完成。请继续删除剩余数据。',
          )}
        </p>
      )}
      <div className="delete-school-confirm">
        <p className="delete-school-warning">
          <strong>{t('Deleting cannot be undone.', '删除后无法恢复。')}</strong>
          {t(' ', '')}
          {t(
            'The school closes at once for teachers, parents and the TV display, and all of its data is deleted permanently: teachers, students, parent links, attendance and leave records, reports, programs, settings and the activity log, including graduate records still within their 10-year retention. Teacher sign-in accounts lose all access but are not removed from sign-in.',
            '园所会立即对教师、家长和显示屏关闭，其全部数据将被永久删除：教师、学员、家长关联、出勤和请假记录、报表、班型、设置和操作记录，包括仍在 10 年保留期内的毕业学员记录。教师登录账号会失去全部访问权限，但账号本身不会被删除。',
          )}
        </p>
        {!unfinished && (
          <label className="family-field">
            {t(
              `Type the school name “${name}” to confirm`,
              `请输入园所名称「${name}」以确认`,
            )}
            <input
              value={typed}
              autoComplete="off"
              disabled={running}
              onChange={(event) => setTyped(event.currentTarget.value)}
            />
          </label>
        )}
        <div className="school-settings-actions">
          <button
            className="primary-button delete-school-button"
            type="button"
            disabled={!confirmed || running}
            onClick={async () => {
              setFailed(false);
              setProgress({ phase: 'closing' });
              try {
                await deleteSchool(
                  doc(db, 'schools', schoolId),
                  uid,
                  setProgress,
                );
                onDeleted();
              } catch {
                setFailed(true);
              }
            }}
          >
            {unfinished
              ? t('Continue deleting', '继续删除')
              : t('Delete permanently', '永久删除')}
          </button>
          {!unfinished && onCancel && (
            <button
              className="secondary-button"
              type="button"
              disabled={running}
              onClick={onCancel}
            >
              {t('Cancel', '取消')}
            </button>
          )}
        </div>
        {running && (
          <p role="status">
            {progress.phase === 'closing'
              ? t('Closing the school…', '正在关闭园所…')
              : progress.phase === 'scanning'
                ? t(
                    `Finding data… ${progress.checked} / ${progress.total}`,
                    `正在查找数据… ${progress.checked} / ${progress.total}`,
                  )
                : t(
                    `Deleting… ${progress.deleted} / ${progress.total}`,
                    `正在删除… ${progress.deleted} / ${progress.total}`,
                  )}
          </p>
        )}
        {failed && (
          <p role="alert">
            {t(
              'Deletion stopped before it finished. The school stays closed; check the connection and select the button again to continue.',
              '删除中途停止。园所保持关闭，请检查网络后再次点击按钮继续。',
            )}
          </p>
        )}
      </div>
    </section>
  );
}
