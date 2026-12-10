// Migrations by schemaVersion (SPEC 4.4). Every slide file and the manifest carry schemaVersion,
// so one slide can be read, validated and migrated alone. A migration takes a raw document at
// version n and returns it at version n + 1; validateDeck runs the chain before parsing and
// reports a `migrated` issue at severity 1 so the writer knows the file will change on save.
// Version 0 is the unversioned form (no schemaVersion field); the only migration today stamps it.
//
// RELIABILITY-19 (hardening HR-O#5): a rollback reads what the release after it wrote. A field a
// release adds raises the minor (deck.ts SCHEMA_MINOR) and is stamped as `schemaMinor` on the
// files that release writes. `parseTolerant` reads such a file by keeping the fields this release
// does not know and writing them back where they stood, so the bytes round trip; a file of this
// release's own minor keeps the strict schema, so a typo is still an `unknown_field`. A file of a
// newer major (a renamed field) is refused with `upgrade_pending`. The mutations a version record
// holds carry slides, so they take the same chain (`migrateMutations`).
//
// A removed optional field takes no new version (`RETIRED`): the files a release writes without
// it stay readable by the release before it, so the rollback gate holds, and the read drops the
// field before the strict parse, reports a `migrated` issue at its pointer, and the file loses it
// on its next save. A rename still raises SCHEMA_VERSION with a migration in MIGRATIONS.
import type { z } from 'zod';

import type { Slide } from './deck.ts';
import { SCHEMA_MINOR, SCHEMA_VERSION, slideSchema } from './deck.ts';
import { joinPointer } from './pointer.ts';

export type MigrationTarget = 'deck' | 'slide';

export type Migration = {
  from: number;
  to: number;
  /** One sentence for the issue message and the docs. */
  note: string;
  deck: (raw: Record<string, unknown>) => Record<string, unknown>;
  slide: (raw: Record<string, unknown>) => Record<string, unknown>;
};

export const CURRENT_SCHEMA_VERSION: number = SCHEMA_VERSION;
export const CURRENT_SCHEMA_MINOR: number = SCHEMA_MINOR;

const stamp = (raw: Record<string, unknown>): Record<string, unknown> => {
  const { schemaVersion: _dropped, ...rest } = raw;
  return { schemaVersion: 1, ...rest };
};

export const MIGRATIONS: ReadonlyArray<Migration> = [
  {
    from: 0,
    to: 1,
    note: 'stamps schemaVersion 1 on a file written before the field existed',
    deck: stamp,
    slide: stamp,
  },
];

/** A removed field: the file it sat in, its path there, and one sentence for the issue. */
export type RetiredField = { target: MigrationTarget; path: ReadonlyArray<string>; note: string };

/**
 * The removed fields a read drops. The timed advance went on 2026-11-16 (Kevin: "presentations
 * shouldnt have autoplay ... u should do it on your own"): no timer moves a slide, so a slide's
 * `advance` and the deck's `defaults.advance` are dropped and the show waits for a click or a key.
 */
export const RETIRED: ReadonlyArray<RetiredField> = [
  {
    target: 'slide',
    path: ['advance'],
    note: 'The timed advance is removed; the slide waits for a click or a key',
  },
  {
    target: 'deck',
    path: ['defaults', 'advance'],
    note: 'The timed advance is removed; every slide waits for a click or a key',
  },
];

export type MigrationResult = {
  value: Record<string, unknown>;
  /** The versions the document passed through: [] when it was already current. */
  applied: number[];
  /** The removed fields the read dropped (`RETIRED`) by pointer: [] when none. */
  retired: Array<{ pointer: string; note: string }>;
  /** Set when the document claims a version newer than this package knows. */
  ahead?: number;
};

function readVersion(raw: Record<string, unknown>): number {
  const value = raw.schemaVersion;
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

/** The minor a file was written at: its `schemaMinor` when that is an integer above 0, else 0. */
export function readMinor(raw: Record<string, unknown>): number {
  const value = raw.schemaMinor;
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0;
}

/** `raw` without the field at `path`, copied along the path; null when the field is absent. */
function withoutField(
  raw: Record<string, unknown>,
  path: ReadonlyArray<string>,
): Record<string, unknown> | null {
  const [head, ...rest] = path;
  if (head === undefined || !Object.hasOwn(raw, head)) return null;
  if (rest.length === 0) {
    const { [head]: _dropped, ...kept } = raw;
    return kept;
  }
  const child = raw[head];
  if (!isRecord(child)) return null;
  const next = withoutField(child, rest);
  return next === null ? null : { ...raw, [head]: next };
}

/**
 * Runs the migration chain on a raw manifest or slide up to the current version, then drops the
 * removed fields of `RETIRED`. The input is never changed in place.
 */
export function migrate(raw: Record<string, unknown>, target: MigrationTarget): MigrationResult {
  let value = raw;
  let version = readVersion(raw);
  const applied: number[] = [];
  const retired: MigrationResult['retired'] = [];
  if (version > CURRENT_SCHEMA_VERSION) return { value, applied, retired, ahead: version };
  while (version < CURRENT_SCHEMA_VERSION) {
    const step = MIGRATIONS.find((migration) => migration.from === version);
    if (step === undefined) break;
    value = step[target](value);
    version = step.to;
    applied.push(version);
  }
  for (const field of RETIRED) {
    if (field.target !== target) continue;
    const next = withoutField(value, field.path);
    if (next === null) continue;
    value = next;
    retired.push({ pointer: joinPointer(field.path), note: field.note });
  }
  return { value, applied, retired };
}

/** A pointer at a removed field of `target` or inside one: `/advance`, `/advance/afterMs`. */
function retiredPointer(target: MigrationTarget, pointer: string): boolean {
  return RETIRED.some((field) => {
    if (field.target !== target) return false;
    const retired = joinPointer(field.path);
    return pointer === retired || pointer.startsWith(`${retired}/`);
  });
}

/**
 * The documents chain over a list of raw mutations, as a version record stores them: the slide
 * of a `slide.insert` or a `slide.replace` is migrated like a slide file, so a record written
 * before a migration replays after it. A `slide.set` or a `deck.set` at a removed field
 * (`RETIRED`) keeps its place without its value, the unset of a field no document carries, so the
 * record and its inverse still replay. Every other entry, and a value that is not a list, comes
 * back as it is for the schema to judge. The input is never changed in place.
 */
export function migrateMutations(list: unknown): unknown {
  if (!Array.isArray(list)) return list;
  return list.map((mutation: unknown) => {
    if (!isRecord(mutation)) return mutation;
    const target =
      mutation.op === 'slide.set' ? 'slide' : mutation.op === 'deck.set' ? 'deck' : null;
    if (target !== null) {
      if (typeof mutation.path !== 'string' || !retiredPointer(target, mutation.path))
        return mutation;
      if (!('value' in mutation)) return mutation;
      const { value: _dropped, ...unset } = mutation;
      return unset;
    }
    if (!isRecord(mutation.slide)) return mutation;
    if (mutation.op !== 'slide.insert' && mutation.op !== 'slide.replace') return mutation;
    const migrated = migrate(mutation.slide, 'slide');
    const changed = migrated.applied.length > 0 || migrated.retired.length > 0;
    return changed ? { ...mutation, slide: migrated.value } : mutation;
  });
}

/**
 * The slide a `slide.insert` or a `slide.replace` carries, read the way a slide file is: the
 * chain first, then the schema, keeping the fields of a newer minor. The reducer's one parse of a
 * slide, so the undo of a removal and the restore of a version replay a slide a newer release
 * wrote after a rollback.
 */
export function parseMutationSlide(raw: unknown): TolerantParse<Slide> {
  return parseTolerant(slideSchema, isRecord(raw) ? migrate(raw, 'slide').value : raw);
}

/** A field kept from a newer minor: where it was, as a JSON pointer, and the minor that wrote it. */
export type KeptField = { pointer: string; minor: number };

export type TolerantParse<T> =
  { success: true; data: T; kept: KeptField[] } | { success: false; error: z.ZodError };

type Path = ReadonlyArray<string | number>;
type Unknown = { path: Path; keys: string[]; minor: number };

function childOf(value: unknown, segment: string | number): unknown {
  if (Array.isArray(value)) return typeof segment === 'number' ? value[segment] : undefined;
  return isRecord(value) ? value[String(segment)] : undefined;
}

function at(value: unknown, path: Path): unknown {
  let node = value;
  for (const segment of path) node = childOf(node, segment);
  return node;
}

/**
 * The minor that governs the object at `path`: the `schemaMinor` of the nearest object on the
 * way down from the root that carries one (a slide inside a record's mutation answers for itself),
 * and `floor` above the root when no object carries one.
 */
function minorAt(root: unknown, path: Path, floor: number): number {
  let node = root;
  let minor = isRecord(node) && 'schemaMinor' in node ? readMinor(node) : floor;
  for (const segment of path) {
    node = childOf(node, segment);
    if (isRecord(node) && 'schemaMinor' in node) minor = readMinor(node);
  }
  return minor;
}

/**
 * The unknown keys of a failed parse when every issue is one and each lies in an object of a
 * minor above this release's, else null (the failure stands as it is).
 */
function newerFields(root: unknown, error: z.ZodError, floor: number): Unknown[] | null {
  const out: Unknown[] = [];
  for (const issue of error.issues) {
    if (issue.code !== 'unrecognized_keys') return null;
    const path: (string | number)[] = [];
    for (const segment of issue.path) {
      if (typeof segment === 'symbol') return null;
      path.push(segment);
    }
    if (!isRecord(at(root, path))) return null;
    const minor = minorAt(root, path, floor);
    if (minor <= CURRENT_SCHEMA_MINOR) return null;
    out.push({ path, keys: [...issue.keys], minor });
  }
  return out;
}

/**
 * Parses `value` with `schema`; a value of a newer minor whose only faults are fields this
 * release does not know is parsed without them, and the fields are put back on the parsed
 * value in the places and the key order they had, so a canonical file written by the newer
 * release serializes to the same bytes (RELIABILITY-19). Anything else fails as `safeParse` does.
 * `minor` is the minor of a value that carries no `schemaMinor` of its own, 0 when not given: an
 * action's answer, built from documents whose stamps it does not carry (the wave 3b verify's
 * finding 2), passes the minor that holds for it.
 */
export function parseTolerant<T>(
  schema: z.ZodType<T>,
  value: unknown,
  options: { minor?: number } = {},
): TolerantParse<T> {
  const first = schema.safeParse(value);
  if (first.success) return { success: true, data: first.data, kept: [] };
  const fields = newerFields(value, first.error, options.minor ?? 0);
  if (fields === null || fields.length === 0) return { success: false, error: first.error };
  const stripped = structuredClone(value);
  for (const field of fields) {
    const object = at(stripped, field.path) as Record<string, unknown>;
    for (const key of field.keys) delete object[key];
  }
  const second = schema.safeParse(stripped);
  if (!second.success) return { success: false, error: second.error };
  let data: unknown = second.data;
  const kept: KeptField[] = [];
  // the deepest objects first, so an object rebuilt above them takes the rebuilt child
  const order = [...fields].sort((a, b) => b.path.length - a.path.length);
  for (const field of order) {
    const original = at(value, field.path) as Record<string, unknown>;
    const parsed = at(data, field.path);
    if (!isRecord(parsed)) continue;
    const unknown = new Set(field.keys);
    const rebuilt: Record<string, unknown> = {};
    for (const key of Object.keys(original)) {
      if (unknown.has(key)) rebuilt[key] = structuredClone(original[key]);
      else if (key in parsed) rebuilt[key] = parsed[key];
    }
    for (const key of Object.keys(parsed)) if (!(key in rebuilt)) rebuilt[key] = parsed[key];
    const parentPath = field.path.slice(0, -1);
    const last = field.path.at(-1);
    if (last === undefined) data = rebuilt;
    else {
      const parent = at(data, parentPath);
      if (Array.isArray(parent) && typeof last === 'number') parent[last] = rebuilt;
      else if (isRecord(parent)) parent[String(last)] = rebuilt;
      else continue;
    }
    for (const key of field.keys)
      kept.push({ pointer: joinPointer([...field.path, key]), minor: field.minor });
  }
  kept.sort((a, b) => (a.pointer < b.pointer ? -1 : a.pointer > b.pointer ? 1 : 0));
  return { success: true, data: data as T, kept };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
