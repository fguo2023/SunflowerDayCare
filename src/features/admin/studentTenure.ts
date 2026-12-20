import type { Locale } from '../../app/locale';

const schoolTimeZone = 'America/Los_Angeles';

function schoolDate(at: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: schoolTimeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(at);
  const part = (type: string) =>
    Number(parts.find((entry) => entry.type === type)?.value);
  return { year: part('year'), month: part('month'), day: part('day') };
}

// Whole calendar months between two moments, counted on the school's
// Pacific calendar: Sep 15 to Oct 14 is 0 months, Sep 15 to Oct 15 is 1.
export function tenureMonths(from: Date, to: Date) {
  const start = schoolDate(from);
  const end = schoolDate(to);
  const months =
    (end.year - start.year) * 12 +
    (end.month - start.month) -
    (end.day < start.day ? 1 : 0);
  return Math.max(0, months);
}

export function formatTenure(months: number, locale: Locale) {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (locale === 'zh-CN') {
    if (months === 0) return '不足1个月';
    return `${years ? `${years}年` : ''}${rest ? `${rest}个月` : ''}`;
  }
  if (months === 0) return 'Under 1 month';
  const yearText = years ? `${years} yr` : '';
  const monthText = rest ? `${rest} mo` : '';
  return [yearText, monthText].filter(Boolean).join(' ');
}
