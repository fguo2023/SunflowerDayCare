import type { ReactNode } from 'react';
import { FunTitle } from '../../app/FunTitle';
import { DropoffReminder } from './DropoffMessageInbox';

/**
 * Which halves of 葵籽送接 open by themselves (owner, 2026-12-28): while
 * children are still on their way (a drop-off time or an unread drop-off
 * message), 追光入园 is open and 星光接园 folded; once they are all checked
 * in, the other way round. A pickup arrival or unread pickup message always
 * opens 星光接园, so it is never hidden.
 */
export function sendPickupAutoOpen({
  pendingDropoffs,
  unreadDropoffs,
  arrivedPickups,
  unreadPickups,
}: {
  pendingDropoffs: number;
  unreadDropoffs: number;
  arrivedPickups: number;
  unreadPickups: number;
}) {
  const dropoffBusy = pendingDropoffs > 0 || unreadDropoffs > 0;
  const pickupBusy = arrivedPickups > 0 || unreadPickups > 0;
  return {
    dropoff: dropoffBusy,
    pickup: !dropoffBusy || pickupBusy,
    /** A tap holds until this changes. */
    key: `${dropoffBusy}-${pickupBusy}`,
  };
}

/**
 * One half of 葵籽送接 (owner, 2026-12-28): 追光入园 or 星光接园 behind a
 * heading that folds it. Folded, the heading still says what is waiting and
 * how many messages are unread. The content stays mounted, so a reply being
 * written is kept.
 */
export function SendPickupSection({
  id,
  emoji,
  title,
  summary,
  unread,
  open,
  onToggle,
  className,
  children,
}: {
  id: string;
  emoji: string;
  title: string;
  summary: string;
  unread: number;
  open: boolean;
  onToggle: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={['send-pickup-part', className].filter(Boolean).join(' ')}
      data-open={open}
      aria-labelledby={id}
    >
      <h2 id={id}>
        <button
          type="button"
          className="send-pickup-toggle"
          aria-expanded={open}
          aria-controls={id + '-body'}
          onClick={onToggle}
        >
          <FunTitle emoji={emoji}>{title}</FunTitle>
          {!open && <span className="send-pickup-summary">{summary}</span>}
          {!open && <DropoffReminder count={unread} />}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </h2>
      <div id={id + '-body'} className="send-pickup-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}
