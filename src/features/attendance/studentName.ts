export function studentName(displayName: string, preferredName?: unknown) {
  return typeof preferredName === 'string' && preferredName.trim()
    ? preferredName.trim()
    : displayName;
}
