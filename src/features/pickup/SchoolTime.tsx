import { useLocale } from '../../app/locale';
import { formatClockTime } from '../../app/clockFormat';
import { schoolTimeZone } from './schoolPickupTime';

export function SchoolTime({
  at,
  shortZone = false,
}: {
  at: Date | number;
  shortZone?: boolean;
}) {
  const { clockFormat, t } = useLocale();
  return (
    <time dateTime={new Date(at).toISOString()}>
      {formatClockTime(at, clockFormat, { timeZone: schoolTimeZone })}{' '}
      {shortZone ? 'PT' : t('PT', '太平洋时间')}
    </time>
  );
}
