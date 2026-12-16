export type ClockFormat = '12h' | '24h';

export function formatClockTime(
  at: Date | number,
  format: ClockFormat,
  options: Pick<Intl.DateTimeFormatOptions, 'timeZone' | 'second'> = {},
) {
  return new Intl.DateTimeFormat('en-US', {
    ...options,
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: format === '24h' ? 'h23' : 'h12',
  }).format(at);
}
