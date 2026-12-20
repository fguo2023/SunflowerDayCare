import { useLocale } from '../../app/locale';
import { formatTenure, tenureMonths } from './studentTenure';

// 学龄: whole months enrolled, as a badge for current students and as plain
// text for graduates (counted up to the graduation date).
export function StudentTenure({
  from,
  until,
  badge,
}: {
  from: Date;
  until: Date;
  badge: boolean;
}) {
  const { t, locale } = useLocale();
  const months = tenureMonths(from, until);
  const text = formatTenure(months, locale);
  const label = t('Time enrolled', '学龄');
  return badge ? (
    <span className="student-tenure" aria-label={`${label}: ${text}`}>
      <span aria-hidden="true">{label}</span> {text}
    </span>
  ) : (
    <p className="pickup-status">{`${label}${t(': ', '：')}${text}`}</p>
  );
}

type RosterTimeKind = 'added' | 'enrolled' | 'inactive' | 'graduated';

const labels: Record<RosterTimeKind, [string, string]> = {
  added: ['Added', '添加时间'],
  enrolled: ['Enrolled', '入园日期'],
  inactive: ['Deactivated', '停用时间'],
  graduated: ['Graduated', '毕业日期'],
};

// The school runs on Pacific time; show a plain "PT" rather than the
// browser's GMT offset or a PST/PDT abbreviation.
export function StudentAddedTime({
  addedAt,
  kind = 'added',
}: {
  addedAt: Date | null | undefined;
  kind?: RosterTimeKind;
}) {
  const { t, locale, clockFormat } = useLocale();
  const label = t(...labels[kind]);

  if (addedAt === undefined) {
    return (
      <p className="pickup-status">
        {t(`Loading ${label.toLowerCase()} time…`, `正在读取${label}…`)}
      </p>
    );
  }
  if (addedAt === null) {
    return (
      <p className="pickup-status">
        {`${label}${t(': not recorded', '：未记录')}`}
      </p>
    );
  }

  // A graduation is a date, not a moment: show the Pacific calendar day only.
  if (kind === 'graduated' || kind === 'enrolled') {
    return (
      <p className="pickup-status">
        {`${label}${t(': ', '：')}`}
        <time dateTime={addedAt.toISOString()}>
          {new Intl.DateTimeFormat(locale, {
            timeZone: 'America/Los_Angeles',
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          }).format(addedAt)}
        </time>
      </p>
    );
  }

  return (
    <p className="pickup-status">
      {`${label}${t(': ', '：')}`}
      <time dateTime={addedAt.toISOString()}>
        {`${new Intl.DateTimeFormat(locale, {
          timeZone: 'America/Los_Angeles',
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          hourCycle: clockFormat === '24h' ? 'h23' : 'h12',
        }).format(addedAt)} PT`}
      </time>
    </p>
  );
}
