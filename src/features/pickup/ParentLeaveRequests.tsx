import type { DocumentReference } from 'firebase/firestore';
import { useEffect, useId, useRef, useState } from 'react';
import { useMessageNotifications } from '../../app/messageNotifications';
import { useLocale } from '../../app/locale';
import { AttendanceConfirmationAction } from '../attendance/AttendanceConfirmationAction';
import {
  submitLeaveRequest,
  updateLeaveRequestReason,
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
    timeZone: 'UTC',
  }),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }),
};

// The school's lists show the year and leave out the weekday (owner,
// 2026-12-25).
const fullDateFormats = {
  en: new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }),
};

export function leaveDates(
  locale: keyof typeof dayFormats,
  request: { startDate: string; endDate: string },
  style: 'short' | 'full' = 'short',
) {
  const formats = style === 'full' ? fullDateFormats : dayFormats;
  const day = (value: string) =>
    formats[locale].format(new Date(`${value}T00:00:00Z`));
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

type RequestGroup = 'pending' | 'approved' | 'declined' | 'withdrawn';
const groupLabels: Record<RequestGroup, readonly [string, string]> = {
  pending: ['Waiting for the school', '等待审批'],
  approved: ['Approved', '已同意'],
  declined: ['Not approved', '未同意'],
  withdrawn: ['Withdrawn', '已撤回'],
};

/**
 * One request in the parent's queue. While it is pending the parent may
 * correct the reason or withdraw it; each change counts only once the
 * school's server confirms it.
 */
export function ParentLeaveRequestItem({
  school,
  request,
  childName,
  withdrawn = false,
  onWithdrawn,
}: {
  school: DocumentReference;
  request: LeaveRequest;
  childName: string;
  withdrawn?: boolean;
  onWithdrawn?: (request: LeaveRequest) => void;
}) {
  const { locale, t } = useLocale();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(request.reason);
  const [state, setState] = useState<
    'saving' | 'saved' | 'save-failed' | 'withdrawing' | 'withdraw-failed'
  >();
  const busy = state === 'saving' || state === 'withdrawing';

  async function saveReason() {
    setState('saving');
    try {
      await updateLeaveRequestReason(school, request.id, draft);
      setEditing(false);
      setState('saved');
    } catch {
      setState('save-failed');
    }
  }

  async function withdraw() {
    setState('withdrawing');
    try {
      await withdrawLeaveRequest(school, request.id);
      onWithdrawn?.(request);
    } catch {
      setState('withdraw-failed');
    }
  }

  return (
    <li
      className="leave-request"
      data-status={withdrawn ? 'withdrawn' : request.status}
    >
      <div className="leave-request-head">
        <strong>{childName}</strong>
        {withdrawn ? (
          <span className="leave-request-status" data-status="withdrawn">
            {t('Withdrawn', '已撤回')}
          </span>
        ) : (
          <LeaveRequestStatus status={request.status} />
        )}
      </div>
      <p>{leaveDates(locale, request)}</p>
      {editing ? (
        <form
          className="parent-leave-edit"
          onSubmit={(event) => {
            event.preventDefault();
            void saveReason();
          }}
        >
          <label className="family-field">
            {t('Reason (optional)', '原因（选填）')}
            <textarea
              value={draft}
              rows={2}
              maxLength={maxLeaveReasonLength}
              disabled={busy}
              onChange={(event) => setDraft(event.currentTarget.value)}
            />
          </label>
          <div className="leave-actions">
            <button
              className="leave-action-button"
              type="submit"
              disabled={busy || draft.trim() === request.reason}
            >
              {state === 'saving'
                ? t('Saving…', '正在保存…')
                : t('Save reason', '保存原因')}
            </button>
            <button
              className="leave-action-button"
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setDraft(request.reason);
                setState(undefined);
              }}
            >
              {t('Cancel', '取消')}
            </button>
          </div>
        </form>
      ) : (
        <p className="pickup-status">
          {request.reason
            ? t(`Reason: ${request.reason}`, `原因：${request.reason}`)
            : t('No reason given', '未填写原因')}
        </p>
      )}
      {request.reply && (
        <p className="leave-request-reply">
          {t(`School: ${request.reply}`, `园所回复：${request.reply}`)}
        </p>
      )}
      {withdrawn && (
        <p className="pickup-status">
          {t(
            'Withdrawn; the school no longer sees it. It disappears when you reload.',
            '已撤回，园所不再看到这条申请；刷新页面后不再显示。',
          )}
        </p>
      )}
      {!withdrawn && request.status === 'pending' && !editing && (
        <div className="leave-actions">
          <button
            className="leave-action-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft(request.reason);
              setEditing(true);
              setState(undefined);
            }}
          >
            {t('Edit reason', '修改原因')}
          </button>
          <AttendanceConfirmationAction
            className="leave-action-button leave-action-danger"
            label={t('Withdraw request', '撤回申请')}
            question={t('Withdraw this leave request?', '撤回这条请假申请？')}
            instruction={t(
              `${childName}, ${leaveDates(locale, request)}. The school will no longer see it.`,
              `${childName}，${leaveDates(locale, request)}。撤回后园所不再看到这条申请。`,
            )}
            confirmLabel={t('Withdraw', '撤回申请')}
            disabled={busy}
            onConfirm={() => void withdraw()}
          >
            {state === 'withdrawing'
              ? t('Withdrawing…', '正在撤回…')
              : t('Withdraw', '撤回')}
          </AttendanceConfirmationAction>
        </div>
      )}
      {state === 'saved' && (
        <p className="pickup-status" role="status">
          {t('Reason saved.', '原因已保存。')}
        </p>
      )}
      {state === 'save-failed' && (
        <p role="alert">
          {t(
            'The reason was not saved. The school may have answered already; check the connection and try again.',
            '原因未保存。园所可能已经处理，请检查网络后重试。',
          )}
        </p>
      )}
      {state === 'withdraw-failed' && (
        <p role="alert">
          {t(
            'Could not withdraw. The school may have answered already; check again.',
            '无法撤回，园所可能已经处理，请再查看一次。',
          )}
        </p>
      )}
    </li>
  );
}

/**
 * Parents ask the school for leave for a linked child and follow each
 * request. The form stays closed until they choose Ask for leave (owner,
 * 2026-12-25). Nothing is sent offline: a request is shown as sent only
 * once the school's server has it.
 */
export function ParentLeaveRequests({
  school,
  uid,
  familyChildren,
  notifyOn = false,
}: {
  school: DocumentReference;
  uid: string;
  familyChildren: readonly FamilyChild[];
  /** The header bell is on (owner, 2026-12-28). */
  notifyOn?: boolean;
}) {
  const { t } = useLocale();
  const id = useId();
  const today = schoolDayAt(Date.now());
  const requestWindow = leaveRequestWindow(today);
  const { earliest, latest } = requestWindow;
  const [requests, setRequests] = useState<LeaveRequest[] | 'failed'>();
  // Withdrawn requests are deleted; they stay listed until the page reloads.
  const [withdrawn, setWithdrawn] = useState<LeaveRequest[]>([]);
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const [studentId, setStudentId] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<'sending' | 'sent' | 'failed'>();
  useEffect(
    () =>
      watchOwnLeaveRequests(school, uid, setRequests, () =>
        setRequests('failed'),
      ),
    [school, uid],
  );
  // A request decided after the page loaded notifies, without its details.
  useMessageNotifications(
    notifyOn,
    'leave',
    requests === undefined || requests === 'failed'
      ? undefined
      : requests
          .filter(({ status }) => status !== 'pending')
          .map(({ id, status }) => `${id}\n${status}`),
    '/parent',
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

  function collapse() {
    setOpen(false);
    toggle.current?.focus({ preventScroll: true });
    toggle.current?.scrollIntoView({ block: 'nearest' });
  }

  async function send() {
    if (sending || !chosen || problem) return;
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
      collapse();
    } catch {
      setStatus('failed');
    }
  }

  if (familyChildren.length === 0) return null;
  const listed = Array.isArray(requests) ? requests : [];
  const groups: [RequestGroup, LeaveRequest[]][] = [
    ['pending', listed.filter(({ status }) => status === 'pending')],
    ['approved', listed.filter(({ status }) => status === 'approved')],
    ['declined', listed.filter(({ status }) => status === 'declined')],
    ['withdrawn', withdrawn],
  ];
  const pendingCount = listed.filter(
    ({ status }) => status === 'pending',
  ).length;
  return (
    <section
      className="panel family-panel parent-leave-requests"
      aria-labelledby={`${id}-heading`}
    >
      {/* One button opens the whole leave area: the form and the list. */}
      <h2 id={`${id}-heading`}>
        <button
          ref={toggle}
          className="leave-review-toggle parent-leave-toggle"
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          aria-disabled={sending || undefined}
          onClick={() => {
            if (sending) return;
            setOpen(!open);
            setStatus(undefined);
          }}
        >
          <span>{t('Ask for leave', '申请请假')}</span>
          {pendingCount > 0 && (
            <span className="leave-review-count">
              {t(`${pendingCount} waiting`, `${pendingCount} 条待审批`)}
            </span>
          )}
          <span aria-hidden="true" className="leave-review-chevron" />
        </button>
      </h2>
      {status === 'sent' && (
        <p className="pickup-status" role="status">
          {t(
            'Request sent. The school will review it.',
            '申请已送达，等待园所审批。',
          )}
        </p>
      )}
      <div id={`${id}-body`} className="parent-leave-body" hidden={!open}>
        {open && (
          <form
            className="parent-leave-form"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <p className="pickup-status">
              {t(
                'The school reviews each request. Once approved, your child shows as on leave instead of absent.',
                '园所核对后会审批。同意后，孩子在这些日期显示为请假，不算缺席。',
              )}
            </p>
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
            <div className="parent-leave-form-actions">
              <button
                className="primary-button"
                type="submit"
                disabled={sending || !chosen || problem !== undefined}
              >
                {sending
                  ? t('Sending…', '正在发送…')
                  : t('Send request', '发送申请')}
              </button>
              <button
                className="secondary-button"
                type="button"
                disabled={sending}
                onClick={collapse}
              >
                {t('Collapse', '收起')}
              </button>
            </div>
            {status === 'failed' && (
              <p role="alert">
                {t(
                  'The request was not sent. Check the connection and try again.',
                  '申请未送达，请检查网络后重试。',
                )}
              </p>
            )}
          </form>
        )}

        {open && (
          <>
            <h3>{t('My requests', '我的请假申请')}</h3>
            {requests === undefined ? (
              <p role="status">{t('Loading…', '正在读取…')}</p>
            ) : requests === 'failed' ? (
              <p role="alert">
                {t(
                  'Could not load your requests. Check the connection and reload.',
                  '无法读取请假申请，请检查网络后刷新页面。',
                )}
              </p>
            ) : listed.length === 0 && withdrawn.length === 0 ? (
              <p className="pickup-status">
                {t('No leave requests yet.', '还没有请假申请。')}
              </p>
            ) : (
              groups
                .filter(([, items]) => items.length > 0)
                .map(([group, items]) => (
                  <div className="parent-leave-group" key={group}>
                    <h4>
                      {t(...groupLabels[group])}
                      <span className="parent-leave-count">{items.length}</span>
                    </h4>
                    <ul className="leave-request-list" role="list">
                      {items.map((request) => (
                        <ParentLeaveRequestItem
                          key={request.id}
                          school={school}
                          request={request}
                          childName={nameOf(request.studentId)}
                          withdrawn={group === 'withdrawn'}
                          onWithdrawn={(gone) =>
                            setWithdrawn((current) => [gone, ...current])
                          }
                        />
                      ))}
                    </ul>
                  </div>
                ))
            )}
          </>
        )}
      </div>
    </section>
  );
}
