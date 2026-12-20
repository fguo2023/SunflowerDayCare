import { useLocale } from '../../app/locale';
import { formatClockTime } from '../../app/clockFormat';
import { schoolTimeZone } from './schoolPickupTime';

const zoneName = new Intl.DateTimeFormat('en-US', {
  timeZone: schoolTimeZone,
  timeZoneName: 'short',
});

// The English abbreviation of Pacific time at that moment: PST in winter,
// PDT during daylight saving time.
export function schoolZoneAbbreviation(at: Date | number) {
  return (
    zoneName.formatToParts(at).find(({ type }) => type === 'timeZoneName')
      ?.value ?? 'PT'
  );
}

export function SchoolTime({
  at,
}: {
  at: Date | number;
  // Kept for callers; every time now shows the short English zone.
  shortZone?: boolean;
}) {
  const { clockFormat } = useLocale();
  return (
    <time dateTime={new Date(at).toISOString()}>
      {formatClockTime(at, clockFormat, { timeZone: schoolTimeZone })}{' '}
      {schoolZoneAbbreviation(at)}
    </time>
  );
}
