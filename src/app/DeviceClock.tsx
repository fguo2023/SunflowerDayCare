import { usePickupClock } from '../features/pickup/usePickupClock';
import { useLocale } from './locale';

const dateOptions: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
};
const timeOptions: Intl.DateTimeFormatOptions = {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
};
const formats = {
  en: {
    date: new Intl.DateTimeFormat('en-US', dateOptions),
    time: new Intl.DateTimeFormat('en-US', timeOptions),
  },
  'zh-CN': {
    date: new Intl.DateTimeFormat('zh-CN', dateOptions),
    time: new Intl.DateTimeFormat('zh-CN', timeOptions),
  },
};

export function DeviceClock() {
  const { locale, t } = useLocale();
  const now = usePickupClock();
  const { date, time } = formats[locale];

  return (
    <time
      className="device-clock"
      dateTime={new Date(now).toISOString()}
      title={t('Device local time', '设备本地时间')}
    >
      <span>{date.format(now)}</span>
      <strong>{time.format(now)}</strong>
    </time>
  );
}
