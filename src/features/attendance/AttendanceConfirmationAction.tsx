import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';

export function AttendanceConfirmationAction({
  className = 'primary-button',
  label,
  question,
  instruction,
  instructionClassName,
  confirmLabel,
  fields,
  confirmDisabled = false,
  onOpen,
  onConfirm,
  disabled = false,
  children,
}: {
  className?: string;
  label: string;
  question: string;
  instruction?: string;
  instructionClassName?: string;
  confirmLabel: string;
  fields?: ReactNode;
  confirmDisabled?: boolean;
  onOpen?: () => void;
  onConfirm: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const [confirming, setConfirming] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const instructionId = useId();

  useEffect(() => {
    if (confirming && !dialog.current?.open) dialog.current?.showModal();
  }, [confirming]);

  return (
    <>
      <button
        className={className}
        type="button"
        aria-haspopup="dialog"
        aria-label={label}
        disabled={disabled}
        onClick={() => {
          onOpen?.();
          setConfirming(true);
        }}
      >
        {children}
      </button>
      {confirming && (
        <dialog
          ref={dialog}
          className="attendance-confirmation-dialog"
          aria-labelledby={titleId}
          aria-describedby={instruction ? instructionId : undefined}
          onClose={() => setConfirming(false)}
        >
          <h3 id={titleId}>{question}</h3>
          {fields}
          {instruction && (
            <p id={instructionId} className={instructionClassName}>
              {instruction}
            </p>
          )}
          <div className="confirm-actions">
            <button
              className="secondary-button"
              type="button"
              onClick={() => dialog.current?.close()}
            >
              {t('Cancel', '取消')}
            </button>
            <button
              className="primary-button"
              type="button"
              disabled={confirmDisabled}
              onClick={() => {
                dialog.current?.close();
                onConfirm();
              }}
            >
              {confirmLabel}
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
