import { useId, useState, type ReactNode } from 'react';

export function FamilyInfoIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
    >
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="7.5" r="0.6" />
      <path d="M10.5 11H12v6m-2 0h4" />
    </svg>
  );
}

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
        <FamilyInfoIcon />
      </button>
      {open && (
        <p className="family-help-bubble" role="tooltip" id={id}>
          {children}
        </p>
      )}
    </div>
  );
}
