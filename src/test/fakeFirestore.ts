// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * A small in-memory Firestore for tests that need the REAL repository to read
 * back what it wrote (v0.49.3).
 *
 * `firestoreRepo.test.ts` records calls and stores nothing, which is right for
 * asserting a payload and useless for "sign in, upload, sign out, is the project
 * still somewhere?". This one stores. It models what those questions depend on:
 *
 *   - a `get` of a project that does not exist, or that the reader is not a
 *     member of, is REFUSED (the rules dereference `resource.data`);
 *   - `mergeFields`, with a `FieldPath` into a map, changes only what it names,
 *     and a mask entry missing from the data throws;
 *   - a transaction whose document changed after it was read runs AGAIN;
 *   - a write can be held (`holdProjectWrites`), which is how a page that dies
 *     part-way through an upload looks from the account's side.
 *
 * ⚠️ It is not the rules and not the SDK. The same cases were run on the
 * emulator with the deployed rules before and after this release.
 */

type Data = Record<string, unknown>;
interface Ref { col: string; id: string }

const PROJECTS = 'myscrumbudget_projects';

class FakeFieldPath {
  readonly segments: string[];
  constructor(...segments: string[]) { this.segments = segments; }
}
const DELETE = { deleteField: true };

const clone = <T>(value: T): T => structuredClone(value);

export function createFakeFirestore() {
  const docs = new Map<string, Data>();
  const versions = new Map<string, number>();
  const state = {
    /** Whose session it is; the rules above are judged for them. */
    uid: null as string | null,
    /** After this many more project writes, none is ever answered or stored. `null` = never. */
    holdProjectWrites: null as number | null,
    /** Runs between a transaction's read and its commit. */
    beforeCommit: null as (() => void) | null,
    /** Awaited before every write is stored: the round trip. */
    roundTrip: async () => {},
    /** Awaited before a read outside a transaction is answered. */
    readTrip: async () => {},
    /** Every project id that was read by id. */
    projectGets: [] as string[],
  };
  const key = (ref: Ref) => `${ref.col}/${ref.id}`;

  function put(ref: Ref, data: Data | null) {
    if (data === null) docs.delete(key(ref));
    else docs.set(key(ref), data);
    versions.set(key(ref), (versions.get(key(ref)) ?? 0) + 1);
  }

  function read(ref: Ref) {
    const data = docs.get(key(ref));
    if (ref.col === PROJECTS) {
      state.projectGets.push(ref.id);
      const members = data?.members as Record<string, string> | undefined;
      if (!state.uid || !members?.[state.uid]) {
        throw Object.assign(new Error('refused'), { code: 'permission-denied' });
      }
    }
    return { id: ref.id, exists: () => data !== undefined, data: () => (data ? clone(data) : undefined) };
  }

  function applyPath(target: Data, source: Data, path: string[]) {
    let from: unknown = source;
    for (const part of path) {
      if (typeof from !== 'object' || from === null || !(part in from)) {
        throw Object.assign(new Error(`mask names ${path.join('.')}, which the data lacks`), { code: 'invalid-argument' });
      }
      from = (from as Data)[part];
    }
    let into = target;
    for (const part of path.slice(0, -1)) into = (into[part] ??= {}) as Data;
    const last = path[path.length - 1];
    if (from === DELETE) delete into[last];
    else into[last] = clone(from);
  }

  function write(ref: Ref, data: Data, options?: { mergeFields?: (string | FakeFieldPath)[] }) {
    if (!options?.mergeFields) { put(ref, clone(data)); return; }
    const next = clone(docs.get(key(ref)) ?? {});
    for (const field of options.mergeFields) {
      applyPath(next, data, field instanceof FakeFieldPath ? field.segments : [field]);
    }
    put(ref, next);
  }

  async function held(ref: Ref): Promise<void> {
    await state.roundTrip();
    if (ref.col !== PROJECTS || state.holdProjectWrites === null) return;
    if (state.holdProjectWrites === 0) await new Promise(() => {});
    state.holdProjectWrites -= 1;
  }

  async function runTransaction(_db: unknown, callback: (tx: unknown) => Promise<unknown>) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const seen = new Map<string, number>();
      const writes: (() => void)[] = [];
      const result = await callback({
        get: async (ref: Ref) => { seen.set(key(ref), versions.get(key(ref)) ?? 0); return read(ref); },
        set: (ref: Ref, data: Data, options?: { mergeFields?: (string | FakeFieldPath)[] }) => {
          writes.push(() => write(ref, data, options));
        },
      });
      await state.roundTrip();
      const other = state.beforeCommit;
      state.beforeCommit = null;
      other?.();
      if ([...seen].every(([k, version]) => (versions.get(k) ?? 0) === version)) {
        writes.forEach((apply) => apply());
        return result;
      }
    }
    throw Object.assign(new Error('contention'), { code: 'aborted' });
  }

  /** What `vi.mock('firebase/firestore')` returns. */
  const sdk = {
    doc: (_db: unknown, col: string, id: string): Ref => ({ col, id }),
    collection: (_db: unknown, col: string) => ({ col }),
    where: (field: string, op: string, value: unknown) => ({ field, op, value }),
    query: (from: { col: string }) => from,
    getDoc: async (ref: Ref) => { await state.readTrip(); return read(ref); },
    setDoc: async (ref: Ref, data: Data, options?: { mergeFields?: (string | FakeFieldPath)[] }) => {
      await held(ref);
      write(ref, data, options);
    },
    deleteDoc: async (ref: Ref) => { put(ref, null); },
    // Both queries the repository makes mean "the projects I belong to".
    getDocs: async (from: { col: string }) => {
      await state.readTrip();
      const rows = [...docs].filter(([k, d]) => k.startsWith(`${from.col}/`)
        && state.uid !== null && (d.members as Record<string, string> | undefined)?.[state.uid])
        // Every stored row is server-confirmed: a held write is never stored (v0.50.0 item 3: the move's recogniser).
        .map(([k, d]) => ({ id: k.slice(from.col.length + 1), data: () => clone(d), metadata: { hasPendingWrites: false } }))
        .sort((a, b) => (a.id < b.id ? -1 : 1));
      return { docs: rows, forEach: (fn: (row: (typeof rows)[number]) => void) => rows.forEach(fn) };
    },
    // Answers once, as a listener does when it starts. No test here needs more.
    onSnapshot: (_from: unknown, next: (snapshot: unknown) => void) => {
      let listening = true;
      void state.readTrip().then(() => { if (listening) next({ metadata: { hasPendingWrites: false } }); });
      return () => { listening = false; };
    },
    // v0.50.0 (§5.2): the server reads. This fake has no cache, so every read is a server read; a read trip that the
    // test fails stands for an unreachable server (FAKES.md is to check this against firebase 12.12.1).
    getDocFromServer: async (ref: Ref) => { await state.readTrip(); return read(ref); },
    getDocsFromServer: async (from: { col: string }) => sdk.getDocs(from),
    runTransaction,
    deleteField: () => DELETE,
    FieldPath: FakeFieldPath,
    serverTimestamp: () => '2026-12-17T00:00:00.000Z',
  };

  return {
    sdk,
    state,
    get: (path: string): Data | undefined => docs.get(path),
    set: (path: string, data: Data) => {
      const [col, id] = path.split('/');
      put({ col, id }, clone(data));
    },
    /** The documents of one collection, by id. */
    list: (col: string): Record<string, Data> => Object.fromEntries(
      [...docs].filter(([k]) => k.startsWith(`${col}/`)).map(([k, d]) => [k.slice(col.length + 1), d]),
    ),
    reset: () => {
      docs.clear();
      versions.clear();
      Object.assign(state, {
        uid: null, holdProjectWrites: null, beforeCommit: null, roundTrip: async () => {}, readTrip: async () => {}, projectGets: [],
      });
    },
  };
}

export type FakeFirestore = ReturnType<typeof createFakeFirestore>;
