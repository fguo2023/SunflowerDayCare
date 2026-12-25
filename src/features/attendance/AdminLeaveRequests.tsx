import type { DocumentReference } from 'firebase/firestore';
import { useId, useState } from 'react';
import { formatClockTime } from '../../app/clockFormat';
import { useLocale } from '../../app/locale';
import { leaveDates, LeaveRequestStatus } from '../pickup/ParentLeaveRequests';
import { schoolZoneAbbreviation } from '../pickup/SchoolTime';
import { schoolTimeZone } from '../pickup/schoolPickupTime';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';
import {
  decideLeaveRequest,
  deleteExpiredLeaveRequest,
  LeaveRequestAnsweredError,
  loadExpiredLeaveRequests,
  maxLeaveReplyLength,
  type LeaveRequest,
} from './leaveRequests';

const submittedDayFormats = {
  en: new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: schoolTimeZone,
  }),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    timeZone: schoolTimeZone,
  }),
};

export function pendingLeaveRequestCount(
  requests: readonly LeaveRequest[] | 'failed' | undefined,
) {
  return Array.isArray(requests)
    ? requests.filter(({ status }) => status === 'pending').length
    : 0;
}

/**
 * Administrator: parents' leave requests. Approving records the leave in the
 * same step; declining leaves attendance alone. Either can carry a reply the
 * parent sees.
 */
export function AdminLeaveRequests({
  school,
  adminUid,
  today,
  requests,
  studentName,
  parentName,
}: {
  school: DocumentReference;
  adminUid: string;
  today: string;
  requests: readonly LeaveRequest[] | 'failed' | undefined;
  studentName: (studentId: string) => string;
  parentName: (uid: string) => string;
}) {
  const { t } = useLocale();
  const id = useId();
  if (requests === undefined)
    return (
      <p role="status">{t('Loading leave requests…', '正在读取请假消息…')}</p>
    );
  if (requests === 'failed')
    return (
      <p role="alert">
        {t(
          'Could not load leave requests. Check the connection and reload.',
          '无法读取请假消息，请检查网络后刷新页面。',
        )}
      </p>
    );
  const pending = requests.filter(({ status }) => status === 'pending');
  const answered = requests.filter(({ status }) => status !== 'pending');
  return (
    <section
      className="panel admin-leave-requests"
      aria-labelledby={`${id}-heading`}
    >
      <h2 id={`${id}-heading`}>{t('Leave requests', '请假消息')}</h2>
      <p className="pickup-status">
        {t(
          'Check each request with the family. Approving records the leave; the parent sees the answer and any reply.',
          '与家长核对后审批。同意后自动登记请假；家长端会看到审批结果和回复。',
        )}
      </p>
      <h3>{t(`Waiting (${pending.length})`, `待审批（${pending.length}）`)}</h3>
      {pending.length === 0 ? (
        <p className="pickup-status">
          {t('No requests waiting.', '暂无待审批的请假申请。')}
        </p>
      ) : (
        <ul className="leave-request-list" role="list">
          {pending.map((request) => (
            <PendingRequest
              key={request.id}
              school={school}
              adminUid={adminUid}
              request={request}
              studentName={studentName(request.studentId)}
              parentName={parentName(request.parentUid)}
            />
          ))}
        </ul>
      )}
      <h3>{t('Answered', '已处理')}</h3>
      {answered.length === 0 ? (
        <p className="pickup-status">
          {t('No answered requests.', '暂无已处理的申请。')}
        </p>
      ) : (
        <ul className="leave-request-list" role="list">
          {answered.map((request) => (
            <li
              key={request.id}
              className="leave-request"
              data-status={request.status}
            >
              <RequestSummary
                request={request}
                studentName={studentName(request.studentId)}
                parentName={parentName(request.parentUid)}
              />
              {request.reply && (
                <p className="leave-request-reply">
                  {t(`Reply: ${request.reply}`, `回复：${request.reply}`)}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <ExpiredLeaveRequests
        school={school}
        adminUid={adminUid}
        today={today}
        studentName={studentName}
      />
    </section>
  );
}

function RequestSummary({
  request,
  studentName,
  parentName,
}: {
  request: LeaveRequest;
  studentName: string;
  parentName: string;
}) {
  const { locale, t, clockFormat } = useLocale();
  const submitted =
    request.createdAt === undefined
      ? undefined
      : `${submittedDayFormats[locale].format(request.createdAt)} ${formatClockTime(
          request.createdAt,
          clockFormat,
          { timeZone: schoolTimeZone },
        )} ${schoolZoneAbbreviation(request.createdAt)}`;
  return (
    <>
      <div className="leave-request-head">
        <strong>{studentName}</strong>
        <LeaveRequestStatus status={request.status} />
      </div>
      <p>{leaveDates(locale, request)}</p>
      <p className="pickup-status">
        {request.reason
          ? t(`Reason: ${request.reason}`, `原因：${request.reason}`)
          : t('No reason given', '未填写原因')}
      </p>
      <p className="pickup-status">
        {submitted
          ? t(
              `From ${parentName} · sent ${submitted}`,
              `${parentName} · 提交于 ${submitted}`,
            )
          : t(`From ${parentName}`, `${parentName}`)}
      </p>
    </>
  );
}

function PendingRequest({
  school,
  adminUid,
  request,
  studentName,
  parentName,
}: {
  school: DocumentReference;
  adminUid: string;
  request: LeaveRequest;
  studentName: string;
  parentName: string;
}) {
  const { t } = useLocale();
  const id = useId();
  const [reply, setReply] = useState('');
  const [state, setState] = useState<'saving' | 'failed' | 'answered'>();
  const saving = state === 'saving';

  async function decide(decision: 'approved' | 'declined') {
    setState('saving');
    try {
      // The list moves the request to Answered once the server has it.
      await decideLeaveRequest(school, adminUid, request.id, decision, reply);
      setState(undefined);
    } catch (error) {
      setState(
        error instanceof LeaveRequestAnsweredError ? 'answered' : 'failed',
      );
    }
  }

  return (
    <li className="leave-request" data-status={request.status}>
      <RequestSummary
        request={request}
        studentName={studentName}
        parentName={parentName}
      />
      <label className="family-field" htmlFor={`${id}-reply`}>
        {t('Reply (optional)', '回复（选填）')}
      </label>
      <textarea
        id={`${id}-reply`}
        value={reply}
        rows={2}
        maxLength={maxLeaveReplyLength}
        disabled={saving}
        onChange={(event) => setReply(event.currentTarget.value)}
      />
      <div className="leave-request-actions">
        <button
          className="primary-button"
          type="button"
          disabled={saving}
          onClick={() => void decide('approved')}
        >
          {t('Approve', '同意')}
        </button>
        <button
          className="secondary-button"
          type="button"
          disabled={saving}
          onClick={() => void decide('declined')}
        >
          {t('Decline', '不同意')}
        </button>
      </div>
      {saving && <p role="status">{t('Saving…', '正在保存…')}</p>}
      {state === 'failed' && (
        <p role="alert">
          {t(
            'Not saved. Check the connection and try again.',
            '未保存，请检查网络后重试。',
          )}
        </p>
      )}
      {state === 'answered' && (
        <p role="alert">
          {t(
            'This request was already answered or withdrawn.',
            '该申请已被处理或已撤回。',
          )}
        </p>
      )}
    </li>
  );
}

/** Answered requests a year past their last day, deleted by hand. */
function ExpiredLeaveRequests({
  school,
  adminUid,
  today,
  studentName,
}: {
  school: DocumentReference;
  adminUid: string;
  today: string;
  studentName: (studentId: string) => string;
}) {
  const { t } = useLocale();
  const [expired, setExpired] = useState<LeaveRequest[]>();
  const [status, setStatus] = useState<
    | 'loading'
    | 'load-failed'
    | { deleting: number }
    | { deleted: number }
    | 'delete-failed'
  >();
  const busy =
    status === 'loading' ||
    (typeof status === 'object' && 'deleting' in status);

  async function load() {
    setStatus('loading');
    try {
      setExpired(await loadExpiredLeaveRequests(school, today));
      setStatus(undefined);
    } catch {
      setStatus('load-failed');
    }
  }

  async function deleteAll(requests: LeaveRequest[]) {
    let deleted = 0;
    try {
      for (const request of requests) {
        setStatus({ deleting: requests.length - deleted });
        await deleteExpiredLeaveRequest(
          school,
          adminUid,
          request.id,
          studentName(request.studentId),
        );
        deleted += 1;
      }
      setExpired([]);
      setStatus({ deleted });
    } catch {
      setExpired(requests.slice(deleted));
      setStatus('delete-failed');
    }
  }

  return (
    <div className="leave-request-expired">
      <h3>{t('Expired requests', '到期请假申请')}</h3>
      <p className="pickup-status">
        {t(
          'Answered requests are kept for a year after their last day, then deleted here by hand.',
          '已处理的申请在最后一天后保留一年，之后在这里手动删除。',
        )}
      </p>
      {expired === undefined ? (
        <button
          className="secondary-button"
          type="button"
          disabled={busy}
          onClick={() => void load()}
        >
          {t('Find expired requests', '查找到期申请')}
        </button>
      ) : expired.length === 0 ? (
        <p className="pickup-status">
          {t('No expired requests.', '没有到期的申请。')}
        </p>
      ) : (
        <AttendanceConfirmationAction
          className="secondary-button"
          disabled={busy}
          label={t(
            `Delete ${expired.length} expired requests`,
            `删除 ${expired.length} 条到期申请`,
          )}
          question={t(
            `Delete ${expired.length} expired leave requests for good?`,
            `永久删除 ${expired.length} 条到期请假申请？`,
          )}
          confirmLabel={t('Delete', '删除')}
          onConfirm={() => void deleteAll(expired)}
        >
          {t(
            `Delete ${expired.length} expired requests`,
            `删除 ${expired.length} 条到期申请`,
          )}
        </AttendanceConfirmationAction>
      )}
      {status === 'loading' && (
        <p role="status">{t('Loading…', '正在读取…')}</p>
      )}
      {status === 'load-failed' && (
        <p role="alert">
          {t('Could not load. Try again.', '读取失败，请重试。')}
        </p>
      )}
      {typeof status === 'object' && 'deleting' in status && (
        <p role="status">
          {t(`Deleting… ${status.deleting}`, `正在删除… ${status.deleting}`)}
        </p>
      )}
      {typeof status === 'object' && 'deleted' in status && (
        <p role="status">
          {t(`Deleted ${status.deleted}.`, `已删除 ${status.deleted} 条。`)}
        </p>
      )}
      {status === 'delete-failed' && (
        <p role="alert">
          {t(
            'Some requests were not deleted. Try again.',
            '部分申请未删除，请重试。',
          )}
        </p>
      )}
    </div>
  );
}
