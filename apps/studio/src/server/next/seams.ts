/**
 * The server seams of the Next app (docs/REBUILD.md 4.2 "The rest of the app"): what start.ts
 * bound before the first request under TanStack Start, bound once per process by
 * `ensureServerSeams()`. `instrumentation.ts` calls it at startup on the Node runtime and
 * `route()` (./route.ts) and `withPageScope()` (./page-scope.ts) await the same promise, so a
 * request never runs before the seams are bound, on `next dev` and in a function alike.
 */

/**
 * The seams bound once per server process (the integrator at merge 2; gslides-parity SPEC-3 6.2,
 * 6.4, 6.7, 8.3, 8.13): `authorize()` reads the access record through B2's access store
 * (b2.md R13), the identity runtime finds a share link and lists a caller's decks through the
 * store (b3.md R14a), and an accounts database many instances share (D1) binds the one limiter
 * over its `ts_limits` table for the quotas and the download nonce set (HR-SA#3); hosted without
 * one, the limiter stays in memory per instance and the process logs that once (b4.md section 3).
 * The Redis and Upstash binds left in HR-C#8. Idempotent: binding twice rebinds the same seams.
 */
async function bindServerSeams(): Promise<void> {
  // the seed, the packages and the Blob client before anything opens the store (./hosting.ts)
  (await import('./hosting')).registerNextHosting();
  // the room module is loaded here for its side effect, the pulse rule of every commit of the
  // process (room.ts `setPulseRule`, HR-PS#3), before a request reaches a store
  const [authorize, access, identity, root, , ratelimit, tokens, index, trash] = await Promise.all([
    import('../authorize'),
    import('../access'),
    import('../auth/identity'),
    import('../root'),
    import('../room'),
    import('../ratelimit'),
    import('../tokens'),
    import('../index'),
    import('../trash-state'),
  ]);
  authorize.bindAuthorize({ loadRecord: access.loadAccessRecord, inTrash: trash.inTrash });
  identity.bindIdentityHooks({
    // the link hash index names the deck and one record read answers, read past this instance's
    // cache when the exchange asks (VERIFICATION-3 finding 34 F1 and F2; server/access.ts); a
    // miss falls back to the scan of every stored deck's record
    findShareLink: (hash, options) => access.findShareLink(hash, options),
    deckIndex: (principalId, view) => index.accountDecks({ principalId, admin: false }, view),
    // before an account's rows go, its decks move to the trash and its grants on other decks, its
    // deck index and its picture files go (HR-SD#2); one function, so it is bound once
    beforeDelete: (await import('../auth/account-delete')).beforeAccountDelete,
  });
  // The one limiter (HR-SA#3, AUTH-8): when the accounts engine is one many instances share (D1
  // on both Vercel projects), the quotas and the download tokens' spent set count in its
  // `ts_limits` table, as better-auth's sign in limits do (identity.ts builds it with the runtime).
  // A runtime that cannot be built (a SQLite file named on a hosted process, a half set D1 pair)
  // is the identity paths' to report, as before, and the limiter stays in memory
  let limits: ReturnType<typeof identity.identityRuntime>['limits'] = null;
  try {
    limits = identity.identityRuntime().limits;
  } catch {
    limits = null;
  }
  if (limits !== null) {
    ratelimit.bindRateLimiter(limits);
    tokens.bindSpentSet(tokens.limiterSpentSet(limits));
  }
  // On the platform with none of them: Fluid compute runs several instances, the quotas count per
  // instance and do not hold (VERIFICATION-3 finding 17); one `config.degraded` line names the
  // variables, and the WAF rules carry the limits. A checkout is one process, tmp store or not.
  const platform = process.env.VERCEL !== undefined && process.env.VERCEL !== '';
  ratelimit.warnPerInstanceQuotas(root.isHosted() && platform);
  // on any platform: REDIS_URL or the Upstash pair still set, which nothing reads since HR-C#8
  ratelimit.warnRetiredVariables();
}

const shared = globalThis as typeof globalThis & { __turboslideSeams?: Promise<void> };

/** Binds the seams once per process; every caller awaits the same promise. */
export function ensureServerSeams(): Promise<void> {
  shared.__turboslideSeams ??= bindServerSeams().catch((error: unknown) => {
    shared.__turboslideSeams = undefined;
    throw error;
  });
  return shared.__turboslideSeams;
}
