export const schoolTimeZone = 'America/Los_Angeles';

const localTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: schoolTimeZone,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** A Los Angeles wall-clock time on a day, as milliseconds. */
export function schoolTimeOn(day: string, time: string) {
  for (const zone of ['-08:00', '-07:00']) {
    const at = Date.parse(`${day}T${time}:00${zone}`);
    if (Number.isFinite(at) && localTime.format(at) === time) return at;
  }
  return undefined;
}

const schoolDate = new Intl.DateTimeFormat('en-US', {
  timeZone: schoolTimeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function schoolDayAt(at: number) {
  const { year, month, day } = Object.fromEntries(
    schoolDate.formatToParts(at).map(({ type, value }) => [type, value]),
  );
  return `${year}-${month}-${day}`;
}

export function nextSchoolMidnight(now: number) {
  const today = schoolDayAt(now);
  let start = now;
  let end = now + 36 * 60 * 60 * 1_000;
  while (end - start > 1) {
    const middle = Math.floor((start + end) / 2);
    if (schoolDayAt(middle) === today) start = middle;
    else end = middle;
  }
  return end;
}

export function pickupEstimateFromMinutes(minutes: number, now: number) {
  return new Date(now + minutes * 60_000);
}

export function pickupSecondsRemaining(expectedAt: Date, now: number) {
  return Math.max(0, Math.ceil((expectedAt.getTime() - now) / 1_000));
}

export function pickupMinutesRemaining(expectedAt: Date, now: number) {
  return Math.ceil(pickupSecondsRemaining(expectedAt, now) / 60);
}

export function formatPickupCountdown(seconds: number) {
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const remainder = seconds % 60;
  const minuteSecond = `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  return hours ? `${hours}:${minuteSecond}` : minuteSecond;
}
