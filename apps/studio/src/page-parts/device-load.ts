import { cleanDeviceCode } from '@turboslide/chrome/auth/auth-model';
import type { DeviceRequestFacts } from '@turboslide/chrome/auth/AuthPlate';

import { NO_SIGN_IN } from '../components/home/sign-in-facts';
import type { SignInFacts } from '../components/home/sign-in-facts';
import { getRequest } from '../server/next/request-scope';
import { withPageScope } from '../server/next/page-scope';

/** The deployment's methods, the address of the session and the code's request, read on the server. */
export type DeviceFacts = SignInFacts & {
  address: string | null;
  request: DeviceRequestFacts | null;
};

/**
 * /device's read (gslides-parity SPEC-3 7.7; HR-SA#5, AUTH-7): the deployment's methods, whether
 * the request is signed in and as whom, and, when the address names an 8 character code, the
 * code's request for the signed in person, so the page shows what the key will do and when the
 * code was made. Any failure reads as no sign in, as the old server function answered.
 */
export function readDeviceFacts(rawCode: string): Promise<DeviceFacts> {
  const userCode = cleanDeviceCode(rawCode);
  return withPageScope(async (): Promise<DeviceFacts> => {
    try {
      const { accountSession, identityRuntime } = await import('../server/auth/identity');
      const runtime = identityRuntime();
      if (runtime.auth === null) return { ...NO_SIGN_IN, address: null, request: null };
      const session = await accountSession(runtime, getRequest());
      let request: DeviceRequestFacts | null = null;
      if (session !== null && userCode.length === 8) {
        /* the library's own read of a code by its user code (the statement the Worker lists) */
        const { deviceRequestOf } = await import('../server/auth/device-grant');
        const context = await runtime.auth.$context;
        const row = await context.adapter.findOne<{
          scope?: string | null;
          expiresAt: Date | string;
          status: string;
          userId?: string | null;
        }>({ model: 'deviceCode', where: [{ field: 'userCode', value: userCode }] });
        request = deviceRequestOf(row, session.account.userId);
      }
      return {
        google: runtime.methods.google,
        github: runtime.methods.github,
        email: runtime.methods.email,
        signedIn: session !== null,
        address: session?.account.email ?? null,
        request,
      };
    } catch {
      return { ...NO_SIGN_IN, address: null, request: null };
    }
  });
}
