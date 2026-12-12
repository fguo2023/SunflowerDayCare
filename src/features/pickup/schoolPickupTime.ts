export const schoolTimeZone = 'America/Los_Angeles';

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
