export function isLoopbackHost(hostname: string) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}

// Private home or office network addresses (RFC 1918), used only by opt-in tests.
export function isPrivateLanIPv4(hostname: string) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!match) return false;
  const [a, b, c, d] = match.slice(1).map(Number);
  if ([a, b, c, d].some((part) => part > 255)) return false;
  return (
    a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
  );
}

export function emulatorPreviewAccess(
  development: boolean,
  mode: string,
  hostname: string,
) {
  if (!development && (mode === 'cloud' || mode === 'release')) {
    return {
      management: false,
      admin: true,
      accounts: true,
      display: true,
      lanAccounts: false,
    };
  }
  const loopback = isLoopbackHost(hostname);
  const lan = isPrivateLanIPv4(hostname);
  const lanDisplay =
    development &&
    (mode === 'firebase-emulator-lan' ||
      mode === 'firebase-emulator-lan-accounts');
  const localAccounts =
    development && (mode === 'firebase-emulator' || lanDisplay) && loopback;
  const lanAccounts =
    development && mode === 'firebase-emulator-lan-accounts' && lan;

  return {
    management: loopback,
    admin: localAccounts,
    accounts: localAccounts || lanAccounts,
    display: localAccounts || (lanDisplay && lan),
    lanAccounts,
  };
}

export function readPreviewOrigin(value: string) {
  try {
    const url = new URL(value.trim());
    if (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash
    ) {
      return url;
    }
  } catch {
    // Keep the address editable when it is incomplete or invalid.
  }
  return null;
}

/** Only the separately started LAN accounts site serves mobile sign-in. */
export function mobileAccountOrigin(origin: URL) {
  if (origin.protocol !== 'http:' || !isPrivateLanIPv4(origin.hostname))
    return origin;
  if (origin.port !== '5175') return origin;
  const mobile = new URL(origin.origin);
  mobile.port = '5176';
  return mobile;
}
