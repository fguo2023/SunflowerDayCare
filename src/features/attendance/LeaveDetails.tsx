import { useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import { formatClockTime } from '../../app/clockFormat';
import { schoolZoneAbbreviation } from '../pickup/SchoolTime';
import { schoolTimeZone } from '../pickup/schoolPickupTime';
import { maxLeaveReasonLength, type StudentLeave } from './studentLeaves';
import { EarlyReturnAction } from './EarlyReturnAction';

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
const recordedDayFormats = {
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

/**
 * Staff only: a student's leave covering today, with its dates, reason and
 * when it was recorded. The display never receives the reason.
 */
export function LeaveDetails({
  leave,
  today,
  className = 'attendance-leave',
  onSaveReason,
  onReturn,
  studentName,
  actions,
}: {
  leave: StudentLeave;
  today: string;
  studentName: string;
  onReturn?: (returnDay: string) => Promise<void>;
  className?: string;
  /** Saves a new reason; resolves once the server has it. No editing without it. */
  onSaveReason?: (leaveId: string, reason: string) => Promise<void>;
  /** More actions on the leave, such as the administrator's Delete. */
  actions?: ReactNode;
}) {
  const { locale, t, clockFormat } = useLocale();
  const [draft, setDraft] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // The saved reason shows again once the server copy matches what was saved.
  const [savedReason, setSavedReason] = useState<string>();
  const day = (value: string) =>
    dayFormats[locale].format(new Date(`${value}T00:00:00Z`));
  const dates =
    leave.startDate === leave.endDate
      ? day(leave.startDate)
      : `${day(leave.startDate)} – ${day(leave.endDate)}`;
  const reason = leave.reason.trim();
  const editing = draft !== undefined;
  const tooLong = (draft ?? '').trim().length > maxLeaveReasonLength;
  async function save() {
    if (!onSaveReason || draft === undefined || tooLong) return;
    setSaving(true);
    setFailed(false);
    try {
      await onSaveReason(leave.id, draft);
      setSavedReason(draft.trim());
      setDraft(undefined);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <span className={className}>
      <span className="attendance-leave-dates">
        {t('On leave', '请假')} {dates}
      </span>
      {editing ? (
        <span className="attendance-leave-edit">
          <label>
            <span>{t('Reason for leave', '请假原因')}</span>
            <textarea
              value={draft}
              rows={2}
              maxLength={maxLeaveReasonLength}
              disabled={saving}
              onChange={(event) => setDraft(event.currentTarget.value)}
            />
          </label>
          <span className="attendance-leave-edit-actions">
            <button
              className="primary-button"
              type="button"
              disabled={saving || tooLong || draft.trim() === reason}
              onClick={() => void save()}
            >
              {saving
                ? t('Saving…', '正在保存…')
                : t('Save reason', '保存原因')}
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={saving}
              onClick={() => {
                setDraft(undefined);
                setFailed(false);
              }}
            >
              {t('Cancel', '取消')}
            </button>
          </span>
          {failed && (
            <span role="alert">
              {t(
                'The reason was not saved. Check the connection and try again.',
                '原因未保存，请检查网络后重试。',
              )}
            </span>
          )}
        </span>
      ) : (
        <span className="attendance-leave-reason">
          {reason
            ? t(`Reason: ${reason}`, `原因：${reason}`)
            : t('No reason given', '未填写原因')}
        </span>
      )}
      {/* One row of small buttons, so the card stays short on a phone. */}
      {!editing && (onSaveReason || onReturn || actions) && (
        <span className="leave-actions">
          {onSaveReason && (
            <button
              className="leave-action-button"
              type="button"
              aria-label={t(
                `Edit the reason for ${studentName}`,
                `修改 ${studentName} 的请假原因`,
              )}
              onClick={() => {
                setDraft(leave.reason);
                setFailed(false);
              }}
            >
              {t('Edit reason', '修改原因')}
            </button>
          )}
          {onReturn && (
            <EarlyReturnAction
              name={studentName}
              leave={leave}
              today={today}
              onReturn={onReturn}
              className="leave-action-button"
            />
          )}
          {actions}
        </span>
      )}
      {savedReason !== undefined && savedReason === reason && !editing && (
        <span className="attendance-leave-saved" role="status">
          {t('Reason saved.', '原因已保存。')}
        </span>
      )}
      {leave.createdAt !== undefined && (
        <span className="attendance-leave-recorded">
          {t('Recorded ', '登记于 ')}
          {recordedDayFormats[locale].format(leave.createdAt)}{' '}
          {formatClockTime(leave.createdAt, clockFormat, {
            timeZone: schoolTimeZone,
          })}{' '}
          {schoolZoneAbbreviation(leave.createdAt)}
        </span>
      )}
    </span>
  );
}
