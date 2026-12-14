/**
 * The build's commit as the footer prints it (docs/SITE.md, the footer). next.config.ts sets
 * `TURBOSLIDE_BUILD_STAMP` at build time from server/build-commit.ts (VERCEL_GIT_COMMIT_SHA, else
 * the TURBOSLIDE_BUILD_COMMIT stamp the production guard passes as a build variable), cut to
 * seven characters, or empty; Next writes the value into the bundle. Where nothing sets it
 * (vitest) it reads as null.
 */
const stamp = process.env.TURBOSLIDE_BUILD_STAMP;

export const BUILD_COMMIT: string | null = typeof stamp === 'string' && stamp !== '' ? stamp : null;
