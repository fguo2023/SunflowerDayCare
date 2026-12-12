export function demoDayResetKey(day: string) {
  return `sunflower-connect-demo-day-reset:v1:${day}`;
}

export function readDemoDayReset(
  storage: Pick<Storage, 'getItem'>,
  day: string,
) {
  const version = Number(storage.getItem(demoDayResetKey(day)));
  return Number.isSafeInteger(version) && version > 0 ? version : 0;
}

export function currentDemoDayReset(day: string) {
  try {
    return readDemoDayReset(window.localStorage, day);
  } catch {
    return 0;
  }
}
