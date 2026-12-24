// The identity database's tables as Kysely reads them (gslides-parity SPEC-3 7.3, 7.4, 7.7;
// research 03 D2, E2, F): better-auth's core tables (`user`, `session`, `account`,
// `verification`) and its device authorization table, which the library migrates itself
// (db.ts runs `getMigrations`), and Turboslide's own tables, migrated here with Kysely's schema
// builder so one statement set serves SQLite and D1:
//
//   ts_alias       anonymousId -> userId, the link written when a signed in session first arrives
//                  in a browser that carried an anonymous cookie (7.4); history is never rewritten
//   ts_api_key     the agent tokens (7.7): a `ts_` key hashed with SHA-256 at rest, its owner, its
//                  scopes, expiry, last use and revocation. The same columns better-auth's API
//                  key plugin keeps, so a later swap to `@better-auth/api-key` reads the rows
//   ts_profile     what better-auth's user row does not hold: the admin flag, the avatar choice,
//                  the avatar key prefix and the deletion stamp (7.4, 7.6)
//   ts_mail        the captured outgoing mail under TURBOSLIDE_MAIL=capture (11.4), read by
//                  admin.mail.list
//   ts_quota       small counters with a reset time (avatar uploads per identity per day, device
//                  code attempts), so a second instance sees the same count
//   ts_principal   the principal records on the D1 engine (docs/CLOUDFLARE.md 4.2; the row
//                  `realtime.departed-guest.name-stable`): one row per principal with the record
//                  as JSON, `last_seen_at` and `expires_at` in epoch milliseconds, so every
//                  instance reads one name for one person; the file store keeps its own
//                  copy on the other engines (principal.ts)
//   ts_schema      one row `turboslide` carrying the schema version a boot wrote after it migrated
//                  (CLOUDFLARE.md 4.2): a cold instance on the D1 engine reads it once and skips
//                  the few dozen statements of the two migration sets when it matches
//   ts_limits      the one limiter's counters (HR-SA#3, ratelimit.ts and limits.ts): a fixed
//                  window per key, the key a SHA-256 digest, `reset_at` in epoch milliseconds, so
//                  the sign in limits, the application quotas and the spent download tokens hold
//                  across every instance of a deployment
//
// The two control tables of the realtime Worker (`rt_open`, `rt_flags`, CLOUDFLARE.md 3.6.2) are
// not here: the wrangler migration apps/realtime-worker/migrations/0001_control.sql makes and seeds
// them, since the Worker reads them without the function and runs no code at deploy.
//
// Booleans are integers and dates ISO strings in every table, on both engines, so a row reads the
// same whatever the dialect (node:sqlite binds neither type).
import type { Kysely } from 'kysely';

export type UserTable = {
  id: string;
  name: string;
  email: string;
  emailVerified: number | boolean;
  image: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
};

export type SessionTable = {
  id: string;
  expiresAt: string | Date;
  token: string;
  createdAt: string | Date;
  updatedAt: string | Date;
  ipAddress: string | null;
  userAgent: string | null;
  userId: string;
};

export type AccountTable = {
  id: string;
  accountId: string;
  providerId: string;
  userId: string;
  accessToken: string | null;
  refreshToken: string | null;
  idToken: string | null;
  accessTokenExpiresAt: string | Date | null;
  refreshTokenExpiresAt: string | Date | null;
  scope: string | null;
  password: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
};

export type VerificationTable = {
  id: string;
  identifier: string;
  value: string;
  expiresAt: string | Date;
  createdAt: string | Date;
  updatedAt: string | Date;
};

export type AliasTable = {
  anonymousId: string;
  userId: string;
  linkedAt: string;
};

export type ApiKeyTable = {
  id: string;
  name: string;
  prefix: string;
  /** The first six characters after the prefix, so a list can name a key without its secret. */
  start: string;
  /** sha256 hex of the whole key. */
  hash: string;
  userId: string;
  /** A JSON array of scopes. */
  scopes: string;
  enabled: number;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
};

export type ProfileTable = {
  userId: string;
  admin: number;
  /** The avatar choice as JSON (SPEC-3 7.6), null for the default. */
  avatar: string | null;
  /** The random 128 bit prefix of the picture files, rotated on every change (10 F43). */
  avatarKey: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MailTable = {
  id: string;
  kind: string;
  toAddress: string;
  subject: string;
  text: string;
  html: string | null;
  /** A JSON object of the headers the mail carried (List-Unsubscribe and its companion). */
  headers: string;
  createdAt: string;
};

export type QuotaTable = {
  key: string;
  count: number;
  resetAt: string;
};

export type PrincipalTable = {
  principal_id: string;
  /** The `PrincipalRecord` as JSON (packages/identity/src/principal.ts). */
  record: string;
  /** `lastSeenAt` of the record in epoch milliseconds, for the hourly touch rule. */
  last_seen_at: number;
  /** `lastSeenAt` plus the 90 day TTL in epoch milliseconds; a row past it reads as missing. */
  expires_at: number;
};

export type SchemaTable = {
  k: string;
  v: string;
};

type LimitsTable = {
  /** The SHA-256 hex of the counted key (limits.ts), never the key itself. */
  key: string;
  count: number;
  /** When the window ends, in epoch milliseconds (a string when a driver answers a bigint). */
  reset_at: number | string;
};

export type AuthDatabase = {
  user: UserTable;
  session: SessionTable;
  account: AccountTable;
  verification: VerificationTable;
  ts_alias: AliasTable;
  ts_api_key: ApiKeyTable;
  ts_profile: ProfileTable;
  ts_mail: MailTable;
  ts_quota: QuotaTable;
  ts_principal: PrincipalTable;
  ts_schema: SchemaTable;
  ts_limits: LimitsTable;
};

/** The names of Turboslide's own tables, in creation order. */
export const TURBOSLIDE_TABLES = [
  'ts_alias',
  'ts_api_key',
  'ts_profile',
  'ts_mail',
  'ts_quota',
  'ts_principal',
  'ts_schema',
  'ts_limits',
] as const;

/**
 * The version of the whole identity schema, the library's tables and Turboslide's together, as the
 * `ts_schema` row records it on the D1 engine. Bump it when a table or a column changes here, and
 * when the better-auth dependency moves to a version whose tables differ, so the next cold
 * instance runs the two migration sets once more; a row that matches skips them.
 *
 * A table only added stays on the current version (HR-SA#3's `ts_limits`): on D1 the table comes
 * from its wrangler migration, applied before the push, and the Worker's `/db` refuses every
 * schema statement, so a build that read another version would try to migrate through `/db` and
 * fail. The release before keeps reading this value, so it boots on the newer database and its
 * rollback holds (docs/hardening/HARDENING.md 1.3 item 4).
 *
 * The version names the schema, not the installed library: better-auth 1.7.31 makes the tables of
 * 1.7.4, so the value stays (the 2026-12-24 upgrade).
 */
export const AUTH_SCHEMA_VERSION = 'better-auth 1.7.4; turboslide 2026-10-01.1';
export const AUTH_SCHEMA_KEY = 'turboslide';

/** Creates Turboslide's tables when they are missing; idempotent on both engines. */
export async function migrateTurboslideTables(db: Kysely<AuthDatabase>): Promise<void> {
  await db.schema
    .createTable('ts_alias')
    .ifNotExists()
    .addColumn('anonymousId', 'text', (col) => col.primaryKey())
    .addColumn('userId', 'text', (col) => col.notNull())
    .addColumn('linkedAt', 'text', (col) => col.notNull())
    .execute();
  await db.schema
    .createIndex('ts_alias_user')
    .ifNotExists()
    .on('ts_alias')
    .column('userId')
    .execute();
  await db.schema
    .createTable('ts_api_key')
    .ifNotExists()
    .addColumn('id', 'text', (col) => col.primaryKey())
    .addColumn('name', 'text', (col) => col.notNull())
    .addColumn('prefix', 'text', (col) => col.notNull())
    .addColumn('start', 'text', (col) => col.notNull())
    .addColumn('hash', 'text', (col) => col.notNull().unique())
    .addColumn('userId', 'text', (col) => col.notNull())
    .addColumn('scopes', 'text', (col) => col.notNull())
    .addColumn('enabled', 'integer', (col) => col.notNull().defaultTo(1))
    .addColumn('expiresAt', 'text')
    .addColumn('lastUsedAt', 'text')
    .addColumn('createdAt', 'text', (col) => col.notNull())
    .addColumn('updatedAt', 'text', (col) => col.notNull())
    .addColumn('revokedAt', 'text')
    .execute();
  await db.schema
    .createIndex('ts_api_key_user')
    .ifNotExists()
    .on('ts_api_key')
    .column('userId')
    .execute();
  await db.schema
    .createTable('ts_profile')
    .ifNotExists()
    .addColumn('userId', 'text', (col) => col.primaryKey())
    .addColumn('admin', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('avatar', 'text')
    .addColumn('avatarKey', 'text')
    .addColumn('deletedAt', 'text')
    .addColumn('createdAt', 'text', (col) => col.notNull())
    .addColumn('updatedAt', 'text', (col) => col.notNull())
    .execute();
  await db.schema
    .createTable('ts_mail')
    .ifNotExists()
    .addColumn('id', 'text', (col) => col.primaryKey())
    .addColumn('kind', 'text', (col) => col.notNull())
    .addColumn('toAddress', 'text', (col) => col.notNull())
    .addColumn('subject', 'text', (col) => col.notNull())
    .addColumn('text', 'text', (col) => col.notNull())
    .addColumn('html', 'text')
    .addColumn('headers', 'text', (col) => col.notNull().defaultTo('{}'))
    .addColumn('createdAt', 'text', (col) => col.notNull())
    .execute();
  await db.schema
    .createTable('ts_quota')
    .ifNotExists()
    .addColumn('key', 'text', (col) => col.primaryKey())
    .addColumn('count', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('resetAt', 'text', (col) => col.notNull())
    .execute();
  await db.schema
    .createTable('ts_principal')
    .ifNotExists()
    .addColumn('principal_id', 'text', (col) => col.primaryKey())
    .addColumn('record', 'text', (col) => col.notNull())
    .addColumn('last_seen_at', 'integer', (col) => col.notNull())
    .addColumn('expires_at', 'integer', (col) => col.notNull())
    .execute();
  await db.schema
    .createTable('ts_schema')
    .ifNotExists()
    .addColumn('k', 'text', (col) => col.primaryKey())
    .addColumn('v', 'text', (col) => col.notNull())
    .execute();
  await db.schema
    .createTable('ts_limits')
    .ifNotExists()
    .addColumn('key', 'text', (col) => col.primaryKey())
    .addColumn('count', 'integer', (col) => col.notNull())
    .addColumn('reset_at', 'bigint', (col) => col.notNull())
    .execute();
}

/**
 * Whether the database carries the current schema version (the `ts_schema` row). False when the
 * table does not exist yet (the first boot against an empty database) or the row names another
 * version; never throws for a missing table.
 */
export async function schemaIsCurrent(db: Kysely<AuthDatabase>): Promise<boolean> {
  try {
    const row = await db
      .selectFrom('ts_schema')
      .select('v')
      .where('k', '=', AUTH_SCHEMA_KEY)
      .executeTakeFirst();
    return row?.v === AUTH_SCHEMA_VERSION;
  } catch {
    return false;
  }
}

/** Writes the current schema version after both migration sets ran. */
export async function markSchemaCurrent(db: Kysely<AuthDatabase>): Promise<void> {
  await db
    .insertInto('ts_schema')
    .values({ k: AUTH_SCHEMA_KEY, v: AUTH_SCHEMA_VERSION })
    .onConflict((oc) => oc.column('k').doUpdateSet({ v: AUTH_SCHEMA_VERSION }))
    .execute();
}

/** An ISO stamp from a value either engine returns for a date column. */
export function stampOf(value: string | Date | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : value;
}

/** A boolean from a value either engine returns for a boolean column. */
export function flagOf(value: number | boolean | null | undefined): boolean {
  return value === true || value === 1;
}
