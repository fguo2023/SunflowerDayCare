import {
  collection,
  onSnapshot,
  query,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useLocale } from '../../app/locale';
import { emulatorBrowser } from '../../config/firebaseEmulatorBrowser';
import { requestTeacherPasswordReset } from '../pickup/passwordReset';
import {
  completeTeacherRecovery,
  verifyTeacherRecovery,
} from './teacherRecovery';

type Teacher = {
  id: string;
  displayName: string;
  accessAccount: boolean;
  active: boolean;
  username?: string;
};
type Recovery = {
  id: string;
  displayName: string;
  status: 'pending' | 'verified';
  teacherUid?: string;
};

export function TeacherRecoveryPanel({
  school,
  reviewerUid,
  teachers,
}: {
  school: DocumentReference;
  reviewerUid: string;
  teachers: Teacher[] | undefined;
}) {
  const { t } = useLocale();
  const [requests, setRequests] = useState<Recovery[]>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<
    'invalid' | 'unconfirmed' | 'link' | 'completed'
  >();
  useEffect(
    () =>
      onSnapshot(
        query(
          collection(school, 'teacherRecoveryRequests'),
          where('status', 'in', ['pending', 'verified']),
        ),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.metadata.fromCache) {
            setRequests(undefined);
            return;
          }
          const records: Recovery[] = [];
          for (const record of snapshot.docs) {
            const { displayName, status, teacherUid } = record.data();
            if (
              typeof displayName !== 'string' ||
              (status !== 'pending' && status !== 'verified') ||
              (status === 'verified' && typeof teacherUid !== 'string')
            ) {
              setFailed(true);
              return;
            }
            records.push({
              id: record.id,
              displayName,
              status,
              ...(typeof teacherUid === 'string' ? { teacherUid } : {}),
            });
          }
          setFailed(false);
          setRequests(records);
        },
        () => setFailed(true),
      ),
    [school],
  );
  async function perform(
    action: () => Promise<void>,
    success?: 'link' | 'completed',
  ) {
    if (busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      await action();
      if (success) setFeedback(success);
    } catch {
      setFeedback('unconfirmed');
    } finally {
      setBusy(false);
    }
  }
  const eligible = teachers?.filter(
    (teacher) => teacher.active && teacher.accessAccount && teacher.username,
  );
  return (
    <details
      className="teacher-fold"
      aria-label={t('Teacher account recovery', '教师账号找回')}
    >
      <summary>
        {t('Teacher account recovery', '教师账号找回')}
        {requests && (
          <span
            className="teacher-fold-count"
            data-pending={requests.length > 0}
          >
            {requests.length}
          </span>
        )}
      </summary>
      <p>
        {t(
          'Verify the person, request number, username and account number independently. Names alone do not prove identity.',
          '请独立核验本人、申请编号、登录名和账号编号；不能仅凭姓名确认身份。',
        )}
      </p>
      {failed ? (
        <p role="alert">
          {t('Could not load recovery requests.', '无法读取找回申请。')}
        </p>
      ) : !requests ? (
        <p role="status">
          {t('Loading recovery requests…', '正在读取找回申请…')}
        </p>
      ) : requests.length === 0 ? (
        <p>{t('No recovery requests.', '暂无找回申请。')}</p>
      ) : (
        <ul className="profile-children">
          {requests.map((request) => {
            const teacher = teachers?.find(
              (item) => item.id === request.teacherUid,
            );
            const username = teacher?.username;
            return (
              <li key={request.id}>
                <p>
                  <strong>{request.displayName}</strong>
                </p>
                <p>
                  {t('Request number', '申请编号')}: <code>{request.id}</code>
                </p>
                {request.status === 'pending' ? (
                  <form
                    className="family-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const teacherUid = String(
                        new FormData(event.currentTarget).get('teacher') ?? '',
                      );
                      if (busy) return;
                      if (!teacherUid) {
                        setFeedback('invalid');
                        return;
                      }
                      void perform(() =>
                        verifyTeacherRecovery(
                          school,
                          request.id,
                          teacherUid,
                          reviewerUid,
                        ),
                      );
                    }}
                  >
                    <label className="family-field">
                      {t('Verified teacher', '已核验的教师')}
                      <select
                        name="teacher"
                        required
                        disabled={busy || !eligible?.length}
                        defaultValue=""
                      >
                        <option value="">
                          {t('Choose a teacher', '选择教师')}
                        </option>
                        {eligible?.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.displayName} — {item.username} — {item.id}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        required
                        disabled={busy || !eligible?.length}
                      />{' '}
                      {t(
                        'I verified the person, request number, username and account number using school records.',
                        '我已按园方资料核验本人、申请编号、登录名和账号编号。',
                      )}
                    </label>
                    <button
                      className="primary-button"
                      type="submit"
                      disabled={busy || !eligible?.length}
                    >
                      {t('Verify and disable access', '核验并停用账号')}
                    </button>
                    {teachers && !eligible?.length && (
                      <p>
                        {t(
                          'No active username-based teacher is available.',
                          '没有可选择的在用登录名教师账号。',
                        )}
                      </p>
                    )}
                  </form>
                ) : teacher && username ? (
                  <>
                    <p>
                      {t('Username', '登录名')}:{' '}
                      <strong>{teacher.username}</strong>
                    </p>
                    <p>
                      {t('Account number', '账号编号')}:{' '}
                      <code>{teacher.id}</code>
                    </p>
                    <p>
                      {t(
                        'Tell the verified teacher their username. Share the link from the local Auth emulator terminal securely; the teacher can paste it into account recovery.',
                        '将登录名告知已核验教师，并将本机 Auth 模拟器终端的链接安全交给教师，在找回页面粘贴后设置新密码。',
                      )}
                    </p>
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={busy || teacher.active}
                      onClick={() =>
                        void perform(
                          () =>
                            requestTeacherPasswordReset(
                              emulatorBrowser.auth,
                              school.id,
                              username,
                            ),
                          'link',
                        )
                      }
                    >
                      {t('Request reset link', '获取重置链接')}
                    </button>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        void perform(
                          () =>
                            completeTeacherRecovery(
                              school,
                              request.id,
                              reviewerUid,
                            ),
                          'completed',
                        );
                      }}
                    >
                      <label>
                        <input
                          type="checkbox"
                          required
                          disabled={busy || teacher.active}
                        />{' '}
                        {t(
                          'The teacher reset the password, signed in, and I matched the account number shown on their page.',
                          '教师已重置密码并登录，我已核对其页面显示的账号编号。',
                        )}
                      </label>
                      <button
                        className="primary-button"
                        type="submit"
                        disabled={busy || teacher.active}
                      >
                        {t('Approve and enable', '同意并启用')}
                      </button>
                    </form>
                    {teacher.active && (
                      <p role="alert">
                        {t(
                          'This account is already enabled. Review its status before continuing.',
                          '此账号已启用，请先核查状态。',
                        )}
                      </p>
                    )}
                  </>
                ) : (
                  <p role="alert">
                    {t(
                      'The teacher account is unavailable. Check the roster.',
                      '教师账号不可用，请检查名单。',
                    )}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {feedback === 'link' && (
        <p role="status">
          {t(
            'If the account exists, check the emulator terminal for a link.',
            '如账号存在，请在模拟器终端查看链接。',
          )}
        </p>
      )}
      {feedback === 'completed' && (
        <p role="status">{t('Teacher enabled.', '教师已启用。')}</p>
      )}
      {feedback === 'invalid' && (
        <p role="alert">{t('Choose a teacher.', '请选择教师。')}</p>
      )}
      {feedback === 'unconfirmed' && (
        <p role="alert">
          {t(
            'The action could not be confirmed. Check the request and teacher status before retrying.',
            '无法确认操作结果，请检查申请和教师状态后再重试。',
          )}
        </p>
      )}
    </details>
  );
}
