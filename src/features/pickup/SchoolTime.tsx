import { useLocale } from '../../app/locale';
import { schoolTimeZone } from './schoolPickupTime';

const options: Intl.DateTimeFormatOptions = {
  timeZone: schoolTimeZone,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
};

const schoolClocks = {
  en: new Intl.DateTimeFormat('en-US', options),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', options),
};

export function SchoolTime({
  at,
  shortZone = false,
}: {
  at: Date | number;
  shortZone?: boolean;
}) {
  const { locale, t } = useLocale();
  return (
    <time dateTime={new Date(at).toISOString()}>
      {schoolClocks[locale].format(at)}{' '}
      {shortZone ? 'PT' : t('PT', '太平洋时间')}
    </time>
  );
}
