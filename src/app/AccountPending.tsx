import type { ReactNode } from 'react';

/**
 * Keeps the sign-in card's place while the page code or the sign-in state
 * loads, so the guide below does not jump when the card appears (owner,
 * 2026-12-28). `withHero` also holds the artwork above the card.
 */
export function AccountPending({
  children,
  withHero = false,
}: {
  children?: ReactNode;
  withHero?: boolean;
}) {
  return (
    <div
      className="account-access-pending"
      data-with-hero={withHero || undefined}
    >
      {children}
    </div>
  );
}
