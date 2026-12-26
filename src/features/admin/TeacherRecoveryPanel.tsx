import {
  collection,
  onSnapshot,
  query,
  where,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import { schoolTimeZone } from '../pickup/schoolPickupTime';
import { closeRecoveryRequest } from './teacherRecovery';
import type { Teacher } from './TeacherRoster';

type ResetRequest = {
  id: string;
  displayName: string;
  message: string;
  submittedAt: Timestamp;
} & ({ status: 'pending' } | { status: 'issued'; teacherUid: string });

export function TeacherRecoveryPanel({
  school,
  reviewerUid,
  teachers,
  busy,
  onSelect,
  selection,
  children,
}: {
  school: DocumentReference;
  reviewerUid: string;
  teachers: Teacher[] | undefined;
  busy: boolean;
  selection?: { requestId: string; teacherId: string };
  onSelect: (id: string, teacher?: Teacher) => void;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const [requests, setRequests] = useState<ResetRequest[]>();
  const [error, setError] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeFailed, setCloseFailed] = useState(false);
  const [reviewing, setReviewing] = useState<string>();
  useEffect(
    () =>
      onSnapshot(
        query(
          collection(school, 'teacherRecoveryRequests'),
          where('status', 'in', ['pending', 'issued']),
        ),
        { includeMetadataChanges: true },
        (snap) => {
          if (snap.metadata.hasPendingWrites) return;
          if (snap.metadata.fromCache) {
            setRequests(undefined);
            return;
          }
          const list: ResetRequest[] = [];
          for (const record of snap.docs) {
            const {
              displayName,
              message = '',
              submittedAt,
              status,
              teacherUid,
            } = record.data();
            if (
              typeof displayName !== 'string' ||
              typeof message !== 'string' ||
              !(submittedAt instanceof Timestamp) ||
              (status !== 'pending' &&
                !(status === 'issued' && typeof teacherUid === 'string'))
            ) {
              setError(true);
              return;
            }
            list.push({
              id: record.id,
              displayName,
              message,
              submittedAt,
              status,
              teacherUid,
            });
          }
          setError(false);
          setRequests(
            list.sort(
              (a, b) => a.submittedAt.toMillis() - b.submittedAt.toMillis(),
            ),
          );
        },
        () => setError(true),
      ),
    [school],
  );
  useEffect(() => {
    if (
      selection &&
      requests &&
      !busy &&
      !requests.some(
        (request) =>
          request.id === selection.requestId && request.status === 'pending',
      )
    ) {
      onSelect(selection.requestId);
    }
  }, [selection, requests, busy, onSelect]);
  const eligible = teachers?.filter(
    (teacher) => teacher.active && teacher.accessAccount,
  );
  const locked = busy || closing;
  async function close(request: ResetRequest) {
    if (locked) return;
    setClosing(true);
    setCloseFailed(false);
    try {
      await closeRecoveryRequest(
        school,
        request.id,
        reviewerUid,
        request.status === 'issued' ? 'completed' : 'dismissed',
      );
      setReviewing(undefined);
      onSelect(request.id);
    } catch {
      setCloseFailed(true);
    } finally {
      setClosing(false);
    }
  }
  return (
    <details
      className="teacher-fold teacher-inbox"
      onToggle={(event) => {
        if (!event.currentTarget.open && !locked) {
          setReviewing(undefined);
          if (selection) onSelect(selection.requestId);
        }
      }}
    >
      <summary>
        {t('Password reset requests', '重置密码请求')}
        {requests && !error && (
          <span
            className="teacher-fold-count"
            data-pending={requests.length > 0}
          >
            {requests.length}
          </span>
        )}
      </summary>
      {error ? (
        <p role="alert">
          {t('Could not load requests.', '无法读取重置密码请求。')}
        </p>
      ) : !requests ? (
        <p role="status">{t('Loading requests…', '正在读取请求…')}</p>
      ) : requests.length === 0 ? (
        <p>{t('No pending requests.', '暂无待处理请求。')}</p>
      ) : (
        <ul className="teacher-list">
          {requests.map((request) => {
            const selected = selection?.requestId === request.id;
            const original =
              request.status === 'issued'
                ? teachers?.find((item) => item.id === request.teacherUid)
                : undefined;
            return (
              <li key={request.id}>
                <div className="teacher-request-heading">
                  <strong>{request.displayName}</strong>
                  <time dateTime={request.submittedAt.toDate().toISOString()}>
                    {request.submittedAt
                      .toDate()
                      .toLocaleString(t('en-US', 'zh-CN'), {
                        dateStyle: 'short',
                        timeStyle: 'short',
                        timeZone: schoolTimeZone,
                      })}
                  </time>
                </div>
                {request.message && (
                  <p className="teacher-message" dir="auto">
                    {request.message}
                  </p>
                )}
                <p>
                  {t('Request number', '请求编号')} · <code>{request.id}</code>
                </p>
                {request.status === 'issued' ? (
                  <>
                    <p role="alert">
                      {t(
                        'A new account has been issued. Check the old account before closing this request.',
                        '新账号已开通。请核对旧账号的停用状态，再完成请求。',
                      )}
                    </p>
                    <strong>
                      {original?.displayName} {original?.username}
                    </strong>
                    {original?.active ? (
                      <p>
                        {t(
                          'Disable this account under Manage in the roster below.',
                          '请在下方名单中点「管理」停用此旧账号。',
                        )}
                      </p>
                    ) : (
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={locked || !original}
                        onClick={() => void close(request)}
                      >
                        {t('Confirm old account disabled', '确认旧账号已停用')}
                      </button>
                    )}
                  </>
                ) : reviewing === request.id ? (
                  <>
                    <p>
                      {t(
                        'Verify the teacher and request number in person. A message alone cannot verify identity.',
                        '请当面核验教师本人和请求编号。仅凭留言无法确认身份。',
                      )}
                    </p>
                    <label className="family-field">
                      {t('Choose a teacher', '选择教师')}
                      <select
                        value={selected ? selection.teacherId : ''}
                        disabled={locked || !eligible?.length}
                        onChange={(e) =>
                          onSelect(
                            request.id,
                            eligible?.find(
                              (item) => item.id === e.currentTarget.value,
                            ),
                          )
                        }
                      >
                        <option value="">
                          {t(
                            'Select by name and username',
                            '按姓名和登录名选择',
                          )}
                        </option>
                        {eligible?.map((teacher) => (
                          <option key={teacher.id} value={teacher.id}>
                            {teacher.displayName} ·{' '}
                            {teacher.username || t('No username', '无登录名')}
                          </option>
                        ))}
                      </select>
                    </label>
                    {eligible?.length === 0 && (
                      <p>
                        {t(
                          'No active teacher accounts.',
                          '没有可选的启用中教师账号。',
                        )}
                      </p>
                    )}
                    {selected ? (
                      children
                    ) : (
                      <div className="confirm-actions">
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={locked}
                          onClick={() => setReviewing(undefined)}
                        >
                          {t('Cancel', '取消')}
                        </button>
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={locked}
                          onClick={() => void close(request)}
                        >
                          {t('Dismiss without changes', '忽略此请求')}
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      setReviewing(request.id);
                      onSelect(request.id);
                      setCloseFailed(false);
                    }}
                  >
                    {t('Review request', '处理请求')}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {closeFailed && (
        <p role="alert">
          {t(
            'Could not close this request. Check the roster and try again.',
            '无法关闭请求，请核对名单后重试。',
          )}
        </p>
      )}
    </details>
  );
}
