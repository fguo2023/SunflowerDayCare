import type { DocumentReference } from 'firebase/firestore';
import { useEffect, useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import {
  submitLeaveRequest,
  watchOwnLeaveRequests,
  withdrawLeaveRequest,
  type LeaveRequest,
} from '../attendance/leaveRequests';
import {
  leaveProblem,
  leaveRequestPastDays,
  leaveRequestWindow,
  maxLeaveReasonLength,
} from '../attendance/studentLeaves';
import type { FamilyChild } from './parentAccountData';
import { schoolDayAt } from './schoolPickupTime';

const dayFormats = {
  en: new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  }),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  }),
};

export function leaveDates(
  locale: keyof typeof dayFormats,
  request: { startDate: string; endDate: string },
) {
  const day = (value: string) =>
    dayFormats[locale].format(new Date(`${value}T00:00:00Z`));
  return request.startDate === request.endDate
    ? day(request.startDate)
    : `${day(request.startDate)} – ${day(request.endDate)}`;
}

export function LeaveRequestStatus({
  status,
}: {
  status: LeaveRequest['status'];
}) {
  const { t } = useLocale();
  return (
    <span className="leave-request-status" data-status={status}>
      {status === 'pending'
        ? t('Waiting for the school', '等待园所审批')
        : status === 'approved'
          ? t('Approved', '已同意')
          : t('Not approved', '未同意')}
    </span>
  );
}

/**
 * Parents ask the school for leave for a linked child and see the answer.
 * Nothing is sent offline: a request is shown as sent only once the
 * school's server has it.
 */
export function ParentLeaveRequests({
  school,
  uid,
  familyChildren,
}: {
  school: DocumentReference;
  uid: string;
  familyChildren: readonly FamilyChild[];
}) {
  const { locale, t } = useLocale();
  const id = useId();
  const today = schoolDayAt(Date.now());
  const requestWindow = leaveRequestWindow(today);
  const { earliest, latest } = requestWindow;
  const [requests, setRequests] = useState<LeaveRequest[] | 'failed'>();
  const [studentId, setStudentId] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<
    'sending' | 'sent' | 'failed' | 'withdrawn' | 'withdraw-failed'
  >();
  useEffect(
    () =>
      watchOwnLeaveRequests(school, uid, setRequests, () =>
        setRequests('failed'),
      ),
    [school, uid],
  );
  const chosen = familyChildren.length === 1 ? familyChildren[0].id : studentId;
  const nameOf = (child: string) =>
    familyChildren.find(({ id }) => id === child)?.name ??
    t('Former link', '已解除关联的学生');
  const problem = leaveProblem(
    { startDate, endDate, reason },
    today,
    requestWindow,
  );
  const sending = status === 'sending';

  async function send() {
    if (!chosen || problem) return;
    setStatus('sending');
    try {
      await submitLeaveRequest(school, uid, {
        studentId: chosen,
        startDate,
        endDate,
        reason,
      });
      setStatus('sent');
      setReason('');
    } catch {
      setStatus('failed');
    }
  }

  async function withdraw(requestId: string) {
    try {
      await withdrawLeaveRequest(school, requestId);
      setStatus('withdrawn');
    } catch {
      setStatus('withdraw-failed');
    }
  }

  if (familyChildren.length === 0) return null;
  return (
    <section
      className="panel family-panel parent-leave-requests"
      aria-labelledby={`${id}-heading`}
    >
      <h2 id={`${id}-heading`}>{t('Ask for leave', '申请请假')}</h2>
      <p className="pickup-status">
        {t(
          'The school reviews each request. Once approved, your child shows as on leave instead of absent.',
          '园所核对后会审批。同意后，孩子在这些日期显示为请假，不算缺席。',
        )}
      </p>
      <form
        className="parent-leave-form"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {familyChildren.length > 1 && (
          <label className="family-field">
            {t('Child', '孩子')}
            <select
              value={studentId}
              required
              disabled={sending}
              onChange={(event) => setStudentId(event.currentTarget.value)}
            >
              <option value="" disabled>
                {t('Choose a child', '请选择孩子')}
              </option>
              {familyChildren.map((child) => (
                <option key={child.id} value={child.id}>
                  {child.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="parent-leave-dates">
          <label className="family-field">
            {t('From', '从')}
            <input
              type="date"
              value={startDate}
              min={earliest}
              max={latest}
              required
              disabled={sending}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setStartDate(value);
                if (endDate < value) setEndDate(value);
              }}
            />
          </label>
          <label className="family-field">
            {t('To', '至')}
            <input
              type="date"
              value={endDate}
              min={startDate || earliest}
              max={latest}
              required
              disabled={sending}
              onChange={(event) => setEndDate(event.currentTarget.value)}
            />
          </label>
        </div>
        <label className="family-field">
          {t('Reason (optional)', '原因（选填）')}
          <textarea
            value={reason}
            rows={2}
            maxLength={maxLeaveReasonLength}
            disabled={sending}
            onChange={(event) => setReason(event.currentTarget.value)}
          />
        </label>
        {problem === 'order' && (
          <p role="alert">
            {t(
              'The last day cannot be before the first day.',
              '结束日期不能早于开始日期。',
            )}
          </p>
        )}
        {problem === 'range' && (
          <p role="alert">
            {t(
              `Choose dates from ${leaveRequestPastDays} days ago to a year ahead.`,
              `请选择 ${leaveRequestPastDays} 天前到一年后之间的日期。`,
            )}
          </p>
        )}
        <button
          className="primary-button"
          type="submit"
          disabled={sending || !chosen || problem !== undefined}
        >
          {sending ? t('Sending…', '正在发送…') : t('Send request', '发送申请')}
        </button>
        {status === 'sent' && (
          <p className="pickup-status" role="status">
            {t(
              'Request sent. The school will review it.',
              '申请已送达，等待园所审批。',
            )}
          </p>
        )}
        {status === 'failed' && (
          <p role="alert">
            {t(
              'The request was not sent. Check the connection and try again.',
              '申请未送达，请检查网络后重试。',
            )}
          </p>
        )}
      </form>

      <h3>{t('My requests', '我的请假申请')}</h3>
      {status === 'withdrawn' && (
        <p className="pickup-status" role="status">
          {t('Request withdrawn.', '申请已撤回。')}
        </p>
      )}
      {status === 'withdraw-failed' && (
        <p role="alert">
          {t(
            'Could not withdraw. The school may have answered already; check again.',
            '无法撤回，园所可能已经处理，请再查看一次。',
          )}
        </p>
      )}
      {requests === undefined ? (
        <p role="status">{t('Loading…', '正在读取…')}</p>
      ) : requests === 'failed' ? (
        <p role="alert">
          {t(
            'Could not load your requests. Check the connection and reload.',
            '无法读取请假申请，请检查网络后刷新页面。',
          )}
        </p>
      ) : requests.length === 0 ? (
        <p className="pickup-status">
          {t('No leave requests yet.', '还没有请假申请。')}
        </p>
      ) : (
        <ul className="leave-request-list" role="list">
          {requests.map((request) => (
            <li
              key={request.id}
              className="leave-request"
              data-status={request.status}
            >
              <div className="leave-request-head">
                <strong>{nameOf(request.studentId)}</strong>
                <LeaveRequestStatus status={request.status} />
              </div>
              <p>{leaveDates(locale, request)}</p>
              <p className="pickup-status">
                {request.reason
                  ? t(`Reason: ${request.reason}`, `原因：${request.reason}`)
                  : t('No reason given', '未填写原因')}
              </p>
              {request.reply && (
                <p className="leave-request-reply">
                  {t(`School: ${request.reply}`, `园所回复：${request.reply}`)}
                </p>
              )}
              {request.status === 'pending' && (
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => void withdraw(request.id)}
                >
                  {t('Withdraw', '撤回申请')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
