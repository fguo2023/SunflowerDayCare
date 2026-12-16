import { FirebaseError } from 'firebase/app';
import { type Auth, sendPasswordResetEmail } from 'firebase/auth';
import { beforeEach, expect, test, vi } from 'vitest';
import { requestPasswordReset } from '../../src/features/pickup/passwordReset';

vi.mock('firebase/auth', () => ({
  sendPasswordResetEmail: vi.fn(),
}));

const auth = {} as Auth;
const send = vi.mocked(sendPasswordResetEmail);

beforeEach(() => {
  send.mockReset();
});

test('requests a reset and treats a nonexistent account the same as success', async () => {
  send.mockResolvedValueOnce(undefined);
  await expect(requestPasswordReset(auth, 'parent@example.test')).resolves.toBe(
    undefined,
  );
  expect(send).toHaveBeenCalledWith(auth, 'parent@example.test');

  send.mockRejectedValueOnce(new FirebaseError('auth/user-not-found', ''));
  await expect(
    requestPasswordReset(auth, 'unknown@example.test'),
  ).resolves.toBe(undefined);
});

test.each(['auth/network-request-failed', 'auth/too-many-requests'])(
  'surfaces %s instead of reporting success',
  async (code) => {
    send.mockRejectedValueOnce(new FirebaseError(code, ''));
    await expect(
      requestPasswordReset(auth, 'parent@example.test'),
    ).rejects.toMatchObject({
      code,
    });
  },
);
