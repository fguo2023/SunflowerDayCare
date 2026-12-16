import { useLocale } from '../../app/locale';

export function formatUsPhone(value: string) {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function PhoneInput({
  defaultValue = '',
  disabled = false,
  required = false,
}: {
  defaultValue?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  const { t } = useLocale();
  return (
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
      defaultValue={formatUsPhone(defaultValue)}
      disabled={disabled}
      required={required}
      onChange={(event) => {
        const input = event.currentTarget;
        const position = input.selectionStart ?? input.value.length;
        const before = input.value.slice(0, position).replace(/\D/g, '').length;
        const digits = input.value.replace(/\D/g, '');
        const count =
          digits.length === 11 && digits.startsWith('1')
            ? Math.max(0, before - 1)
            : before;
        const formatted = formatUsPhone(input.value);
        input.value = formatted;
        let next = 0;
        let seen = 0;
        while (next < formatted.length && seen < count) {
          if (/\d/.test(formatted[next])) seen += 1;
          next += 1;
        }
        input.setSelectionRange(next, next);
      }}
    />
  );
}
