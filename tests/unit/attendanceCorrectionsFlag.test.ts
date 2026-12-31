import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadFlags() {
  vi.resetModules();
  return import('../../src/config/firebaseEmulator');
}

describe('archived clock-out corrections', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('are offered in the cloud build, where GitHub Actions can save at 20:50', async () => {
    vi.stubEnv('MODE', 'cloud');
    vi.stubEnv('PROD', true);
    const flags = await loadFlags();
    expect(flags.attendanceArchiveEnabled).toBe(false);
    expect(flags.attendanceCorrectionsEnabled).toBe(true);
  });

  it('are offered in the release build too', async () => {
    vi.stubEnv('MODE', 'release');
    vi.stubEnv('PROD', true);
    const flags = await loadFlags();
    expect(flags.releaseBuild).toBe(true);
    expect(flags.cloudBuild).toBe(true);
    expect(flags.attendanceCorrectionsEnabled).toBe(true);
    expect(flags.demoEmulatorPassword).toBe('');
  });

  it('stay off in a cloud dev server and in plain tests', async () => {
    vi.stubEnv('MODE', 'cloud');
    vi.stubEnv('PROD', false);
    expect((await loadFlags()).attendanceCorrectionsEnabled).toBe(false);
    vi.unstubAllEnvs();
    expect((await loadFlags()).attendanceCorrectionsEnabled).toBe(false);
  });
});
