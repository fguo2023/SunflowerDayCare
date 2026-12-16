import { usePickupClock } from '../features/pickup/usePickupClock';
import { formatClockTime } from './clockFormat';
import { useLocale } from './locale';

const dateOptions: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
};
const formats = {
  en: new Intl.DateTimeFormat('en-US', dateOptions),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', dateOptions),
};

export function DeviceClock() {
  const { locale, t, clockFormat } = useLocale();
  const now = usePickupClock();

  return (
    <time
      className="device-clock"
      dateTime={new Date(now).toISOString()}
      title={t('Device local time', '设备本地时间')}
    >
      <span>{formats[locale].format(now)}</span>
      <strong>
        {formatClockTime(now, clockFormat, { second: '2-digit' })}
      </strong>
    </time>
  );
}
