export type PickupTime = {
  hour: string;
  minute: string;
  period: string;
};

const schoolTimeZone = 'America/Los_Angeles';
const halfDay = 12 * 60 * 60 * 1_000;

export const schoolClock = new Intl.DateTimeFormat('en-US', {
  timeZone: schoolTimeZone,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const schoolCalendar = new Intl.DateTimeFormat('en-US', {
  timeZone: schoolTimeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function getSchoolTime(at: Date): PickupTime {
  const parts = schoolClock.formatToParts(at);
  return {
    hour: parts.find(({ type }) => type === 'hour')?.value ?? '12',
    minute: parts.find(({ type }) => type === 'minute')?.value ?? '00',
    period: parts.find(({ type }) => type === 'dayPeriod')?.value ?? 'PM',
  };
}

function schoolWallTime(at: number) {
  const parts = new Map(
    schoolCalendar.formatToParts(at).map(({ type, value }) => [type, value]),
  );
  return Date.UTC(
    Number(parts.get('year')),
    Number(parts.get('month')) - 1,
    Number(parts.get('day')),
    Number(parts.get('hour')),
    Number(parts.get('minute')),
    Number(parts.get('second')),
  );
}

export function resolveSchoolPickupTime(
  time: PickupTime,
  now: Date,
): Date | null {
  const schoolDate = new Date(schoolWallTime(now.getTime()));
  const hour = (Number(time.hour) % 12) + (time.period === 'PM' ? 12 : 0);
  const selectedWallTime = schoolDate.setUTCHours(
    hour,
    Number(time.minute),
    0,
    0,
  );

  // Check both offsets on a clock-change day and keep only exact matches.
  const possibleTimes = [selectedWallTime - halfDay, selectedWallTime + halfDay]
    .map((instant) => selectedWallTime - (schoolWallTime(instant) - instant))
    .filter((instant) => schoolWallTime(instant) === selectedWallTime)
    .sort((a, b) => a - b);
  const expectedAt =
    possibleTimes.find((instant) => instant >= now.getTime()) ??
    possibleTimes[0];
  return expectedAt === undefined ? null : new Date(expectedAt);
}

export function pickupSecondsRemaining(expectedAt: Date, now: number) {
  return Math.max(0, Math.ceil((expectedAt.getTime() - now) / 1_000));
}

export function formatPickupCountdown(seconds: number) {
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const remainder = seconds % 60;
  const minuteSecond = `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  return hours ? `${hours}:${minuteSecond}` : minuteSecond;
}
