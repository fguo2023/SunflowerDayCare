import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { relationshipLabel } from '../pickup/guardianRelationship';
import type { DropoffEstimate } from '../pickup/dropoffEstimates';
import { SchoolTime } from '../pickup/SchoolTime';

/**
 * Marks a checked-in child ready for pickup, or undoes it. The parent sees
 * the notice when opening the app; it is never proof for a handoff.
 */
export function PickupReadyAction({
  child,
  readyAt,
  onToggle,
}: {
  child: { id: string; name: string };
  readyAt: number | undefined;
  /** Resolves once the server has the change. */
  onToggle: (childId: string, ready: boolean) => Promise<void>;
}) {
  const { t, w } = useLocale();
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');
  const ready = readyAt !== undefined;
  async function toggle() {
    if (state === 'saving') return;
    setState('saving');
    try {
      await onToggle(child.id, !ready);
      setState('idle');
    } catch {
      setState('failed');
    }
  }
  return (
    <div className="pickup-ready">
      {ready && (
        <p className="pickup-ready-note" role="status">
          {t('Parent told ready at ', '已通知家长可以来接 ')}
          <SchoolTime at={readyAt} />
        </p>
      )}
      <button
        type="button"
        className="secondary-button"
        aria-pressed={ready}
        aria-label={
          ready
            ? t(`Undo ready for ${child.name}`, `取消${child.name}已就绪`)
            : t(`Mark ${child.name} ready`, `标记${child.name}已就绪`)
        }
        disabled={state === 'saving'}
        onClick={() => void toggle()}
      >
        {state === 'saving'
          ? t('Saving…', '正在保存…')
          : ready
            ? t('Undo ready', '取消就绪')
            : w('markReady')}
      </button>
      {state === 'failed' && (
        <p role="alert">
          {t(
            'Not saved. Check the connection and try again.',
            '未能保存，请检查网络后重试。',
          )}
        </p>
      )}
    </div>
  );
}

/** Staff attendance lists show the estimate and the parent's optional message. */
export function DropoffEstimateNote({
  estimate,
}: {
  estimate: DropoffEstimate;
}) {
  const { t, localize } = useLocale();
  const who = relationshipLabel(estimate.relationship, localize);
  return (
    <p className="dropoff-estimate">
      {estimate.expectedAt !== undefined ? (
        <>
          {estimate.arrived
            ? t(`${who} arrived at `, `${who}已到园，待签到 · `)
            : t(`${who} expects to arrive at `, `${who}预计 `)}
          <SchoolTime at={estimate.expectedAt} />
          {estimate.arrived ? t(' · Awaiting check-in', '') : t('', ' 到园')}
        </>
      ) : (
        who
      )}
      {estimate.message && (
        <span className="dropoff-message">
          <span className="dropoff-message-label">
            {t('Message: ', '留言：')}
          </span>
          <bdi>{estimate.message}</bdi>
        </span>
      )}
    </p>
  );
}
