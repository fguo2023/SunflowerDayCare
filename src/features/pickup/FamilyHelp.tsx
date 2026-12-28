import { useId, useState, type ReactNode } from 'react';

/** A tappable explanation next to the controls, without moving the form. */
export function FamilyHelp({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="family-help">
      <button
        type="button"
        className="board-info-toggle"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          setOpen(!open);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v6M12 7.6v.1" />
        </svg>
      </button>
      {open && (
        <p className="family-help-bubble" role="tooltip" id={id}>
          {children}
        </p>
      )}
    </div>
  );
}
