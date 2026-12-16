export function isValidOpeningTime(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export type SchoolHours = { openingTime: string; closingTime: string };

export function validSchoolHours({ openingTime, closingTime }: SchoolHours) {
  return (
    isValidOpeningTime(openingTime) &&
    isValidOpeningTime(closingTime) &&
    openingTime < closingTime
  );
}

export function isWithinSchoolHours(hours: SchoolHours, at: number) {
  if (!hours.openingTime || !hours.closingTime) return true;
  if (!validSchoolHours(hours)) return false;
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Los_Angeles',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
  return time >= hours.openingTime && time < hours.closingTime;
}
