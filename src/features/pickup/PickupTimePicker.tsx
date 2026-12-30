import { useEffect, useId, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import {
  formatPickupCountdown,
  pickupEstimateFromMinutes,
  pickupMinutesRemaining,
  pickupSecondsRemaining,
} from './schoolPickupTime';
import { usePickupClock } from './usePickupClock';

const presets = [5, 10, 15, 20, 30, 45, 60];

function PickupEstimateValue({ expectedAt }: { expectedAt: Date }) {
  const { t } = useLocale();
  const now = usePickupClock();
  const remaining = pickupSecondsRemaining(expectedAt, now);

  if (remaining === 0)
    return (
      <p role="status" className="pickup-status">
        {t('Estimated arrival time reached.', '预计到园时间已到。')}
      </p>
    );
  return (
    <strong
      className="pickup-parent-countdown"
      role="timer"
      aria-label={t('Pickup time remaining', '接领剩余时间')}
    >
      {formatPickupCountdown(remaining)}
    </strong>
  );
}

/** Minute stepper for a custom arrival time; drop-off reuses it. */
export function CustomMinutesEditor({
  value,
  onConfirm,
  onCancel,
  maxMinutes,
  busy,
  confirmLabel,
}: {
  value: Date | null;
  onConfirm: (minutes: number) => void;
  onCancel: () => void;
  maxMinutes: number;
  busy: boolean;
  /** Screen-reader name of the confirm button. */
  confirmLabel?: string;
}) {
  const { t } = useLocale();
  const [minutes, setMinutes] = useState(() =>
    value
      ? Math.min(
          maxMinutes,
          Math.max(1, pickupMinutesRemaining(value, Date.now())),
        )
      : Math.min(15, maxMinutes),
  );
  const stepperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    stepperRef.current?.focus();
  }, []);

  return (
    <form
      className="pickup-time-editor"
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm(minutes);
      }}
    >
      <div
        ref={stepperRef}
        className="pickup-minute-stepper"
        role="group"
        aria-label={t('Adjust arrival minutes', '调整到园时间')}
        tabIndex={-1}
      >
        <button
          className="secondary-button"
          type="button"
          aria-label={t('Subtract one minute', '减少 1 分钟')}
          disabled={minutes === 1}
          onClick={() => setMinutes((current) => Math.max(1, current - 1))}
        >
          −
        </button>
        <output aria-label={t(`${minutes} minutes`, `${minutes} 分钟`)}>
          {t(`${minutes}m`, `${minutes}分`)}
        </output>
        <button
          className="secondary-button"
          type="button"
          aria-label={t('Add one minute', '增加 1 分钟')}
          disabled={minutes >= maxMinutes}
          onClick={() => setMinutes((current) => current + 1)}
        >
          +
        </button>
      </div>
      <div className="pickup-time-buttons">
        <button className="secondary-button" type="button" onClick={onCancel}>
          {t('Cancel', '取消')}
        </button>
        <button
          className="primary-button"
          type="submit"
          disabled={busy}
          aria-label={confirmLabel ?? t('Confirm countdown', '确认倒计时')}
        >
          {t('Confirm', '确认')}
        </button>
      </div>
    </form>
  );
}

export function PickupTimePicker({
  value,
  arrived,
  onSave,
  busy = false,
  maxMinutes = Infinity,
}: {
  value: Date | null;
  arrived: boolean;
  onSave: (time: Date, minutes: number) => void;
  busy?: boolean;
  maxMinutes?: number;
}) {
  const { t, w } = useLocale();
  const [selection, setSelection] = useState<number | 'custom' | null>(null);
  const countdownHeadingId = useId();
  const questionId = useId();
  const confirmationHeadingId = useId();
  const customButtonRef = useRef<HTMLButtonElement>(null);
  const presetButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    if (typeof selection === 'number') {
      cancelButtonRef.current?.focus({ preventScroll: true });
    } else if (selection === null && returnFocus.current) {
      (presetButtonRef.current ?? customButtonRef.current)?.focus();
      returnFocus.current = false;
      presetButtonRef.current = null;
    }
  }, [selection]);

  function closeEditor() {
    returnFocus.current = true;
    setSelection(null);
  }

  function startCountdown(minutes: number) {
    if (busy) return;
    onSave(pickupEstimateFromMinutes(minutes, Date.now()), minutes);
    closeEditor();
  }

  return (
    <section
      className="pickup-time-panel"
      data-confirming={typeof selection === 'number' ? 'true' : undefined}
      aria-labelledby={countdownHeadingId}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && typeof selection === 'number') {
          event.preventDefault();
          closeEditor();
        }
      }}
    >
      <h3 id={countdownHeadingId} className="visually-hidden">
        {w('pickupCountdown')}
      </h3>
      <div className="pickup-time-question">
        <p id={questionId}>
          {t('How many minutes until you arrive?', '您还有几分钟到园？')}
        </p>
        {!arrived &&
          (value ? (
            <PickupEstimateValue key={value.getTime()} expectedAt={value} />
          ) : (
            <p role="status" className="pickup-status">
              {t('No estimate set.', '尚未设置预计到园时间。')}
            </p>
          ))}
      </div>

      {selection !== 'custom' && (
        <>
          <fieldset className="pickup-presets" aria-labelledby={questionId}>
            <div className="pickup-minute-options">
              {presets.map((minutes) => (
                <button
                  className="secondary-button"
                  key={minutes}
                  type="button"
                  aria-pressed={selection === minutes}
                  onClick={(event) => {
                    presetButtonRef.current = event.currentTarget;
                    setSelection(minutes);
                  }}
                >
                  {t(`${minutes} min`, `${minutes} 分钟`)}
                </button>
              ))}
              <button
                ref={customButtonRef}
                className="secondary-button pickup-custom-button"
                type="button"
                // A short label stays on one line in every column width
                // (owner, 2026-12-26); the full name is for screen readers.
                aria-label={t('Custom minutes', '自定义分钟数')}
                onClick={() => {
                  presetButtonRef.current = null;
                  setSelection('custom');
                }}
              >
                {t('Custom', '自定义')}
              </button>
            </div>
          </fieldset>
          {typeof selection === 'number' && (
            <section
              className="pickup-time-confirmation"
              aria-labelledby={confirmationHeadingId}
            >
              <h4 id={confirmationHeadingId}>
                {arrived
                  ? t(
                      `Cancel the arrival and start a ${selection}-minute countdown?`,
                      `取消到达登记，并开始 ${selection} 分钟倒计时？`,
                    )
                  : value
                    ? t(
                        `Set a new ${selection}-minute countdown?`,
                        `将倒计时重新设为 ${selection} 分钟？`,
                      )
                    : t(
                        `Start a ${selection}-minute countdown?`,
                        `开始 ${selection} 分钟的倒计时？`,
                      )}
              </h4>
              <div className="pickup-time-buttons">
                <button
                  ref={cancelButtonRef}
                  className="secondary-button"
                  type="button"
                  onClick={closeEditor}
                >
                  {t('Cancel', '取消')}
                </button>
                <button
                  className="primary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => startCountdown(selection)}
                >
                  {t('Confirm countdown', '确认倒计时')}
                </button>
              </div>
            </section>
          )}
        </>
      )}

      {selection === 'custom' && (
        <CustomMinutesEditor
          value={value}
          maxMinutes={maxMinutes}
          busy={busy}
          onConfirm={startCountdown}
          onCancel={closeEditor}
        />
      )}
    </section>
  );
}
