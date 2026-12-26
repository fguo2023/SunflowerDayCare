import { useState } from 'react';
import type { DocumentReference } from 'firebase/firestore';
import { useLocale } from '../../app/locale';
import {
  newTeacherRecoveryRequest,
  submitTeacherRecoveryRequest,
} from '../admin/teacherRecovery';

export function TeacherRecoveryRequest({
  school,
  onBack,
}: {
  school: DocumentReference;
  onBack: () => void;
}) {
  const { t } = useLocale();
  const [status, setStatus] = useState<
    'saving' | 'sent' | 'unconfirmed' | 'invalid'
  >();
  const [number, setNumber] = useState('');
  return (
    <section
      className="panel family-panel account-access-panel teacher-recovery"
      aria-labelledby="teacher-recovery-title"
    >
      <h2 id="teacher-recovery-title">
        {t('Forgot username or password?', '忘记登录名或密码？')}
      </h2>
      {!number ? (
        <form
          className="family-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (status === 'saving') return;
            const fields = new FormData(event.currentTarget);
            const name = String(fields.get('name') ?? '').trim();
            const message = String(fields.get('message') ?? '').trim();
            if (!name) {
              setStatus('invalid');
              return;
            }
            const request = newTeacherRecoveryRequest(school);
            setNumber(request.id);
            setStatus('saving');
            void submitTeacherRecoveryRequest(request, name, message)
              .then(() => setStatus('sent'))
              .catch(() => setStatus('unconfirmed'));
          }}
        >
          <label className="family-field">
            {t('Teacher name', '教师姓名')}
            <input name="name" autoComplete="name" required maxLength={100} />
          </label>
          <label className="family-field">
            {t(
              'Message to the administrator (optional)',
              '给管理员留言（选填）',
            )}
            <textarea
              name="message"
              maxLength={240}
              rows={3}
              placeholder={t(
                'For example, I forgot my password. I can meet after class.',
                '例如：我忘记了密码，今天下课后可以当面核验。',
              )}
            />
          </label>
          <p className="pickup-status">
            {t(
              'Only your school administrators can read this message. Do not include passwords or child information.',
              '仅本园管理员可查看留言。请勿填写密码或孩子的信息。',
            )}
          </p>
          {status === 'invalid' && (
            <p role="alert">{t('Enter your name.', '请输入教师姓名。')}</p>
          )}
          <button className="primary-button" type="submit">
            {t('Send reset request', '发送重置密码请求')}
          </button>
        </form>
      ) : (
        <div className="teacher-request-receipt">
          {status === 'saving' ? (
            <p role="status">{t('Sending…', '正在发送…')}</p>
          ) : status === 'sent' ? (
            <p role="status">
              {t(
                'Your request has been sent to the school administrator.',
                '重置密码请求已发送给本园管理员。',
              )}
            </p>
          ) : (
            <p role="alert">
              {t(
                'Submission could not be confirmed. Ask the administrator to check this number before resubmitting.',
                '无法确认请求是否送达。请先让管理员核对编号，再决定是否重试。',
              )}
            </p>
          )}
          <p>
            {t('Request number', '请求编号')}
            <br />
            <code>{number}</code>
          </p>
        </div>
      )}
      <ol className="teacher-recovery-steps">
        <li>
          <strong>{t('Verify your identity in person', '当面核验身份')}</strong>
          <p>
            {t(
              'Show your request number to the administrator.',
              '请向管理员出示请求编号，由管理员核验本人。',
            )}
          </p>
        </li>
        <li>
          <strong>
            {t('Collect your new login details', '领取新登录名和一次性密码')}
          </strong>
          <p>
            {t(
              'Your administrator will open a new account and disable the old one.',
              '管理员会为您开通新账号，并停用旧账号。',
            )}
          </p>
        </li>
        <li>
          <strong>
            {t('Sign in and change your password', '登录后更改密码')}
          </strong>
          <p>
            {t(
              'Open Edit profile and set your own password.',
              '用新账号登录后，点「更改资料」设置自己的密码。',
            )}
          </p>
        </li>
      </ol>
      <button
        className="secondary-button"
        type="button"
        disabled={status === 'saving'}
        onClick={onBack}
      >
        {t('Back to sign-in', '返回登录')}
      </button>
    </section>
  );
}
