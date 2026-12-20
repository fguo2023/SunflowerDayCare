import { useEffect, useState } from 'react';
import type { DocumentReference } from 'firebase/firestore';
import { useLocale } from '../../app/locale';
import { maxSchoolNameLength, validSchoolName } from './schoolName';
import {
  requestSchool,
  watchSchoolRequest,
  withdrawSchoolRequest,
  type SchoolRequest,
} from './schoolRequests';

/**
 * Add school: the administrator asks the project owner for another school.
 * Nothing is created here; the owner opens the school and its administrator
 * outside the app, and only then does it appear in the school selector.
 */
export function SchoolRequestPanel({
  school,
  uid,
}: {
  school: DocumentReference;
  uid: string;
}) {
  const { t } = useLocale();
  const [request, setRequest] = useState<SchoolRequest | null>();
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<
    'saving' | 'invalid' | 'failed' | 'sent' | 'withdrawn'
  >();
  const busy = status === 'saving';

  useEffect(
    () =>
      watchSchoolRequest(school.firestore, uid, setRequest, () =>
        setFailed(true),
      ),
    [school, uid],
  );

  return (
    <section
      className="panel school-settings school-request"
      aria-labelledby="school-request-heading"
    >
      <h2 id="school-request-heading">{t('Add school', '添加园所')}</h2>
      <p className="pickup-status">
        {t(
          'Each school is separate, with its own teachers, students and TV display. Send the new school’s name; the project owner opens it and makes you its administrator. It then appears in the school selector.',
          '每个园所独立，教师、学员和显示屏分开。提交新园所名称后，由项目所有者开通并指定您为管理员，之后它会出现在园所选择框中。',
        )}
      </p>
      {failed ? (
        <p role="alert">
          {t(
            'Could not read your request. Check the connection.',
            '无法读取申请，请检查网络连接。',
          )}
        </p>
      ) : request === undefined ? (
        <p role="status">{t('Loading…', '正在读取…')}</p>
      ) : request ? (
        <div className="school-name-summary">
          <p>
            {request.name}
            <small className="school-request-state">
              {t('Waiting for the owner', '等待所有者开通')}
            </small>
          </p>
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={async () => {
              setStatus('saving');
              try {
                await withdrawSchoolRequest(school.firestore, uid);
                setStatus('withdrawn');
              } catch {
                setStatus('failed');
              }
            }}
          >
            {t('Withdraw', '撤回申请')}
          </button>
        </div>
      ) : (
        <form
          className="school-name-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            if (!validSchoolName(draft.trim())) {
              setStatus('invalid');
              return;
            }
            setStatus('saving');
            try {
              await requestSchool(school, uid, draft);
              setDraft('');
              setStatus('sent');
            } catch {
              setStatus('failed');
            }
          }}
        >
          <label className="family-field">
            {t('New school name', '新园所名称')}
            <input
              value={draft}
              maxLength={maxSchoolNameLength}
              required
              autoComplete="off"
              aria-invalid={status === 'invalid'}
              disabled={busy}
              onChange={(event) => {
                setDraft(event.currentTarget.value);
                setStatus(undefined);
              }}
            />
          </label>
          <div className="school-settings-actions">
            <button className="primary-button" type="submit" disabled={busy}>
              {busy
                ? t('Sending…', '正在提交…')
                : t('Send request', '提交申请')}
            </button>
          </div>
        </form>
      )}
      {status === 'invalid' && (
        <p role="alert">
          {t(
            `Enter a name of at most ${maxSchoolNameLength} characters.`,
            `请输入园所名称，最多 ${maxSchoolNameLength} 个字符。`,
          )}
        </p>
      )}
      {status === 'failed' && (
        <p role="alert">
          {t(
            'Could not reach the server. Nothing was changed; try again when online.',
            '无法连接服务器，未做任何更改，请联网后重试。',
          )}
        </p>
      )}
      {status === 'sent' && (
        <p role="status">
          {t(
            'Request sent. The owner will open the school.',
            '申请已提交，等待所有者开通。',
          )}
        </p>
      )}
      {status === 'withdrawn' && (
        <p role="status">{t('Request withdrawn.', '申请已撤回。')}</p>
      )}
    </section>
  );
}
