import { useRef, useState } from 'react';
import { useLocale } from '../../app/locale';

export function formatUsPhone(value: string) {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function formatUsPhoneForDisplay(value: string) {
  const digits = value.replace(/\D/g, '');
  if (
    !/^\+?[0-9()\s.-]+$/.test(value) ||
    !(
      (digits.length === 10 && !value.trim().startsWith('+')) ||
      (digits.length === 11 && digits.startsWith('1'))
    )
  )
    return undefined;
  return formatUsPhone(value);
}

export function limitUsPhoneInput(value: string, previous: string) {
  const digits = value.replace(/\D/g, '');
  if (digits.length > 10) {
    return {
      value:
        digits.length < previous.replace(/\D/g, '').length ? value : previous,
      limited: true,
    };
  }
  return { value: formatUsPhone(value), limited: false };
}

export function PhoneInput({
  defaultValue = '',
  disabled = false,
  required = false,
  ariaInvalid,
  ariaDescribedBy,
}: {
  defaultValue?: string;
  disabled?: boolean;
  required?: boolean;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
}) {
  const { t } = useLocale();
  const [initialValue] = useState(() => formatUsPhone(defaultValue));
  const previous = useRef(initialValue);
  const [limited, setLimited] = useState(false);
  return (
    <>
      <input
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        maxLength={25}
        placeholder="000-000-0000"
        pattern="[0-9]{3}-[0-9]{3}-[0-9]{4}"
        title={t(
          'Enter a 10-digit US phone number.',
          '请输入美国 10 位电话号码。',
        )}
        defaultValue={initialValue}
        disabled={disabled}
        required={required}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        onChange={(event) => {
          const input = event.currentTarget;
          const position = input.selectionStart ?? input.value.length;
          const next = limitUsPhoneInput(input.value, previous.current);
          setLimited(next.limited);
          if (next.limited) {
            input.value = next.value;
            previous.current = next.value;
            const cursor = Math.min(position, next.value.length);
            input.setSelectionRange(cursor, cursor);
            return;
          }
          const before = input.value
            .slice(0, position)
            .replace(/\D/g, '').length;
          input.value = next.value;
          previous.current = next.value;
          let cursor = 0;
          let seen = 0;
          while (cursor < next.value.length && seen < before) {
            if (/\d/.test(next.value[cursor])) seen += 1;
            cursor += 1;
          }
          input.setSelectionRange(cursor, cursor);
        }}
      />
      {limited && (
        <span role="alert">
          {t(
            'Only 10 digits are allowed; extra input was not accepted.',
            '最多输入 10 位数字，多余输入未被接受。',
          )}
        </span>
      )}
    </>
  );
}
