export function studentDisplayLabel(displayName: string) {
  const parts = displayName.trim().split(/ +/);
  const givenName = parts[0];
  if (parts.length === 1) return givenName;

  const [initial] = parts[parts.length - 1];
  return `${givenName} ${initial}.`;
}
