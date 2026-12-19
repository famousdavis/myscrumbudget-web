// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The move: one run, under the account's Web Lock (the SPEC's §7.4; ACCOUNT-CONTRACT §7.1, §7.3, §7.4).
 *
 * 0. Wait for this tab's saves; read the account's settings from the server.
 * 1. Each ticked item is read again with its record, and skipped if it has a `moved` record for this account, an
 *    unchanged `kept` one, or is gone. An item with a `pending` record of this account is NOT skipped: it is retried
 *    against its recorded id (step 2; SPEC §7.4 step 2, probe C), so a page that died mid-move is finished, never
 *    created twice. Its record is written `pending` (a new item's under a new id) and read back BEFORE the first account
 *    write (§7.1): a page that dies from here on leaves a record the settle resolves (§7.5).
 * 2. A retried `pending` record asks the server whether its recorded id exists: exists → never created again;
 *    `absent` → created, but first, if THIS page issued a create for it that has not settled, that create is awaited
 *    for up to 10 s (B5: a refused read of a document whose create is still on its way is not "absent"); any other
 *    answer → it stays `pending`, "couldn't reach your account".
 * 3. The settings merge (`mergeIntoAccount`, R3): the account's settings are never replaced.
 * 4. The create, under a new id (D9), with this browser's provenance (A.3).
 * 5. The prefs entry (colour, archive); the order gains the id only if absent.
 * 6. After the last item, the merge's second pass, after a flush.
 * 7. Records `moved`; one list reload.
 *
 * ⚠️ THE RUN REMOVES NOTHING FROM THIS BROWSER. A moved copy goes only at the result screen's Close, on a fingerprint
 * match (§7.5, R1), and this browser's settings and pool never go (I4, §7.7). Nor does the run write this browser's
 * change log or origin (A.3: a move adds no "import" entry).
 */
import type { AppState, Project, PoolMember, Settings } from '@/types/domain';
import type { MoveProvenance, Repository } from '@/lib/storage/repository';
import { STORAGE_KEYS } from '@/types/storage';
import { DATA_VERSION } from '@/lib/storage/migrations';
import { createLocalStorageRepository, StorageIntegrityError } from '@/lib/storage/localStorage';
import { flushAllAndWait } from '@/lib/storage/pendingSaveRegistry';
import { getChangeLog, getOriginRef, getWorkspaceId } from '@/lib/storage/fingerprint';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { REASON_FAILED, REASON_UNREACHABLE, REASON_UNREADABLE } from '@/lib/spert-account';
import { projectFingerprint } from './fingerprint';
import { buildCandidates, isReadableForMove, type CandidateInput, type Candidates } from './candidates';
import { readHolds, readUploadRecord, removeHold, removeUploadRecord, writeUploadRecord, type UploadRecord } from './holds';
import { ACCT, ACCT_PREFIX, WORKSPACE_KEY, dismissedKey, uploadKey } from './keys';
import { raceSession, withAccountLock, SessionEndedError, WaitTimeoutError } from './locks';
import { recordOperation } from './provenance';
import { isMoveRunning, resetMoveStateForTests, setMoveRunning, subscribeMoveRunning } from './moveState';

/** A ticked item: a project of this browser, or a hold for this account (moved as a new item, D12). */
export type MoveItem =
  | { kind: 'browser'; browserId: string; name: string }
  | { kind: 'hold'; heldId: string; name: string };

export type MoveReason = typeof REASON_UNREACHABLE | typeof REASON_UNREADABLE | typeof REASON_FAILED;

export interface MovedItem { key: string; accountId: string; name: string; fp: string }
export interface MoveResult {
  moved: MovedItem[];
  failed: { key: string; name: string; reason: MoveReason }[];
  /** §7.7's meaning line: moved projects for which the account prices a role, or counts holidays, differently. */
  settingChanged: number;
}

export interface MoveDeps {
  uid: string;
  repository: Repository;
  storage?: Storage;
  /** Test seam: `flushAllAndWait` by default. */
  flush?: () => Promise<void>;
  /** Test seam for a new account id. */
  newId?: () => string;
  now?: () => Date;
}

/** The record key of an item: a hold's is `hold:{heldId}`, so it never collides with a project id. */
export const itemKey = (item: MoveItem): string => (item.kind === 'browser' ? item.browserId : `hold:${item.heldId}`);

const BOUND_B5_MS = 10_000;

// ── Module state: whether a run is in progress (Sign out is refused meanwhile), and this page's unsettled creates. ──
const unsettledCreates = new Map<string, Promise<unknown>>();

export { isMoveRunning, subscribeMoveRunning };
const setRunning = setMoveRunning;
/** Test-only. */
export function resetMoveForTests(): void {
  resetMoveStateForTests();
  unsettledCreates.clear();
}

/** This browser's raw project list, or null when it cannot be read (an unreadable list is never moved, P6). */
export function readBrowserProjects(s: Storage): unknown[] | null {
  try {
    const raw = s.getItem(STORAGE_KEYS.projects);
    if (raw === null) return [];
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/** The item as it is NOW in this browser (step 1), or null if it is gone. */
function readItem(s: Storage, uid: string, item: MoveItem): { project: unknown } | null {
  if (item.kind === 'browser') {
    const list = readBrowserProjects(s);
    const found = list?.find((p) => !!p && typeof p === 'object' && (p as { id?: unknown }).id === item.browserId);
    return found ? { project: found } : null;
  }
  const hold = readHolds(s, uid).find((h) => h.heldId === item.heldId);
  return hold ? { project: hold.project } : null;
}

function readJson<T>(s: Storage, key: string, fallback: T): T {
  try {
    const raw = s.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

/** §7.7: does the account price a role this project uses, or count holidays, differently from this browser? */
function settingDiffers(project: Project, browser: { pool: PoolMember[]; settings: Settings }, account: Settings): boolean {
  const byId = new Map(browser.pool.map((m) => [m.id, m]));
  const roles = new Set<string>();
  for (const rf of project.reforecasts ?? []) {
    for (const a of rf.assignments ?? []) {
      const m = byId.get(a.poolMemberId);
      if (m) roles.add(m.role);
    }
  }
  const rate = (rates: Settings['laborRates'], role: string) => rates.find((r) => r.role === role)?.hourlyRate;
  for (const role of roles) {
    if (rate(browser.settings.laborRates, role) !== rate(account.laborRates, role)) return true;
  }
  const days = (h: Settings['holidays']) => JSON.stringify([...h].map((d) => `${d.startDate}|${d.endDate}`).sort());
  return days(browser.settings.holidays ?? []) !== days(account.holidays ?? []);
}

function reasonOf(err: unknown): MoveReason {
  if (err instanceof WaitTimeoutError || err instanceof SessionEndedError) return REASON_UNREACHABLE;
  if (err instanceof StorageIntegrityError) return REASON_UNREADABLE; // this browser's settings could not be read (F2)
  const code = (err as { code?: string })?.code;
  return code === 'unavailable' || code === 'deadline-exceeded' ? REASON_UNREACHABLE : REASON_FAILED;
}

interface Work {
  item: MoveItem; key: string; project: Project; record: UploadRecord; retried: boolean;
  /** A retried `pending` record whose browser copy no longer matches the fingerprint it was recorded with (P1). */
  edited: boolean;
}

/** The run's context, shared by its steps. */
interface Run {
  uid: string;
  repository: Repository;
  s: Storage;
  flush: () => Promise<void>;
  newId: () => string;
  now: () => Date;
  result: MoveResult;
  /** The items whose record was written `pending`: what a failure of the whole run names. */
  started: { key: string; name: string }[];
}

const fail = (r: Run, key: string, name: string, reason: MoveReason) => { r.result.failed.push({ key, name, reason }); };

/** Step 1 for one item: null when it is skipped (gone, already moved, kept unchanged) or failed. */
function prepare(r: Run, item: MoveItem): Work | null {
  const key = itemKey(item);
  const found = readItem(r.s, r.uid, item);
  if (!found) return null; // gone
  if (!isReadableForMove(found.project)) { fail(r, key, item.name, REASON_UNREADABLE); return null; }
  const project = found.project as Project;
  const fp = projectFingerprint(project);
  const prior = readUploadRecord(r.s, r.uid, key);
  if (prior && (prior.state === 'moved' || (prior.state === 'kept' && prior.fp === fp))) return null;
  const retried = prior?.state === 'pending';
  const record: UploadRecord = {
    accountId: retried ? prior.accountId : r.newId(),
    at: r.now().toISOString(),
    // Contract §7.1 (P1): a retry keeps the fingerprint its record was written with, so a copy edited since is never
    // taken for what the account holds, nor removed at Close (the blind PR reviews' P-07, L5).
    fp: retried ? prior.fp : fp,
    state: 'pending',
    name: project.name,
  };
  if (!writeUploadRecord(r.s, r.uid, key, record)) { fail(r, key, project.name, REASON_FAILED); return null; }
  r.started.push({ key, name: project.name });
  return { item, key, project, record, retried, edited: retried && prior.fp !== fp };
}

/** Step 2 for one item: does its account id exist? null when the account could not say (it stays `pending`). */
async function existence(r: Run, w: Work): Promise<boolean | null> {
  if (!w.retried) return false; // a new id: minted this run
  let answer = await raceSession(r.uid, r.repository.existsOnServer(w.record.accountId));
  const inFlight = unsettledCreates.get(w.record.accountId);
  if (answer === 'absent' && inFlight) {
    // B5: a refused read of a document whose create from this page has not settled is not "absent".
    await raceSession(r.uid, inFlight.catch(() => undefined), BOUND_B5_MS).catch(() => undefined);
    answer = await raceSession(r.uid, r.repository.existsOnServer(w.record.accountId));
  }
  if (answer === 'unknown') { fail(r, w.key, w.project.name, REASON_UNREACHABLE); return null; }
  return answer === 'exists';
}

/** Steps 4–5 for one item. False when it failed (its record stays `pending`). A session end stops the run. */
async function createAndPrefs(r: Run, w: Work, exists: boolean, pool: PoolMember[], provenance: MoveProvenance): Promise<boolean> {
  try {
    if (!exists) {
      const create = r.repository.createMovedProject(w.record.accountId, w.project, pool, provenance);
      unsettledCreates.set(w.record.accountId, create);
      const settled = () => { unsettledCreates.delete(w.record.accountId); };
      void create.then(settled, settled);
      await raceSession(r.uid, create);
    }
    await raceSession(r.uid, r.repository.writeMovedPrefs(w.record.accountId, { color: w.project.color, archived: w.project.archived }));
    return true;
  } catch (err) {
    if (err instanceof SessionEndedError) throw err;
    fail(r, w.key, w.project.name, reasonOf(err));
    return false;
  }
}

/** Step 7: records `moved`, the meaning line, one list reload. */
async function finish(r: Run, landed: Work[], browser: { pool: PoolMember[]; settings: Settings }): Promise<void> {
  for (const w of landed) {
    writeUploadRecord(r.s, r.uid, w.key, { ...w.record, state: 'moved', at: r.now().toISOString() });
    r.result.moved.push({ key: w.key, accountId: w.record.accountId, name: w.project.name, fp: w.record.fp });
  }
  if (landed.length === 0) return;
  // A.3 (RULING-R2-msb12): the run is recorded once, in this sign-in's diagnostics, as v0.49.3's upload recorded itself
  // in this browser's (the same entry, no count). Only when at least one project moved; under the uid the run started
  // as, so an ended session drops it; never in this browser's pair (the run reads that, above, and never writes it).
  recordOperation(r.uid, { op: 'import', entity: 'dataset', source: 'file' });
  const account = await raceSession(r.uid, r.repository.getSettings()).catch(() => null);
  if (account) r.result.settingChanged = landed.filter((w) => settingDiffers(w.project, browser, account)).length;
  cloudSyncBus.emit('projects');
}

async function steps(r: Run, items: MoveItem[]): Promise<void> {
  // 0.
  await raceSession(r.uid, r.flush());
  await raceSession(r.uid, r.repository.getSettings());
  // 1.
  const prepared = items.map((item) => prepare(r, item)).filter((w): w is Work => w !== null);
  // 2.
  const work: { w: Work; exists: boolean }[] = [];
  for (const w of prepared) {
    const exists = await existence(r, w);
    if (exists === null) continue;
    if (!exists && w.edited) {
      // P1: no account item exists, and the copy no longer matches its record: the record is dropped, nothing is
      // created, and the copy stays a candidate.
      removeUploadRecord(r.s, r.uid, w.key);
      fail(r, w.key, w.project.name, REASON_FAILED);
      continue;
    }
    work.push({ w, exists });
  }
  if (work.length === 0) return;
  // 3. The settings merge, over this browser's settings and pool and the projects being moved. This browser's settings
  // are read as the app reads them, through the local repository (`window.localStorage`): absent, the defaults the app
  // prices with; unreadable or of the wrong shape, a `StorageIntegrityError`, and the move fails with "couldn't be read
  // in this browser" (the blind PR reviews' L2: a raw read with `{}` crashed the merge for a browser that never saved
  // Settings).
  const browser = {
    settings: await createLocalStorageRepository().getSettings(),
    pool: readJson<PoolMember[]>(r.s, STORAGE_KEYS.teamPool, []),
  };
  const state = {
    version: DATA_VERSION, msbExportKind: 'dataset', projects: work.map(({ w }) => w.project),
    settings: browser.settings, teamPool: browser.pool,
  } as unknown as AppState;
  const { pool, putIn } = await raceSession(r.uid, r.repository.mergeIntoAccount(state));
  // 4–5. This browser's provenance, read and never written (A.3, B21).
  const provenance: MoveProvenance = { originRef: getOriginRef() || getWorkspaceId(), changeLog: getChangeLog() };
  const landed: Work[] = [];
  for (const { w, exists } of work) {
    if (await createAndPrefs(r, w, exists, pool, provenance)) landed.push(w);
  }
  // 6. The second pass, after a flush: restores what a save during the move took away; it adds only what is missing.
  if (landed.length > 0) {
    await raceSession(r.uid, r.flush());
    await raceSession(r.uid, r.repository.mergeIntoAccount(state, putIn));
  }
  // 7.
  await finish(r, landed, browser);
}

/**
 * Runs the move for the ticked items. Resolves with what moved and what did not; it never removes anything from this
 * browser. A session that ends mid-run stops it (rejects with `SessionEndedError`): the records stay as they are, for
 * the settle (§7.5, B23).
 */
export function runMove(items: MoveItem[], deps: MoveDeps): Promise<MoveResult> {
  const r: Run = {
    uid: deps.uid,
    repository: deps.repository,
    s: deps.storage ?? localStorage,
    flush: deps.flush ?? flushAllAndWait,
    newId: deps.newId ?? (() => crypto.randomUUID()),
    now: deps.now ?? (() => new Date()),
    result: { moved: [], failed: [], settingChanged: 0 },
    started: [],
  };
  return withAccountLock(r.uid, async () => {
    setRunning(true);
    try {
      await steps(r, items);
    } catch (err) {
      if (err instanceof SessionEndedError) throw err;
      // A step shared by every item failed (the flush, a server read, the merge): nothing changed in this browser, and
      // each started item's record stays `pending` for the settle.
      const done = new Set([...r.result.moved.map((m) => m.key), ...r.result.failed.map((f) => f.key)]);
      for (const it of r.started) if (!done.has(it.key)) fail(r, it.key, it.name, reasonOf(err));
    } finally {
      setRunning(false);
    }
    return r.result;
  });
}

// ── Close, Keep and the settle's record pass (the SPEC's §7.5; ACCOUNT-CONTRACT §7.1 R1, §7.4) ───────────────────────

/** Close's and the settle's bound on a server read (§7.5). */
export const CLOSE_WAIT_MS = 10_000;

/** One record to resolve: its item key and what was recorded. */
interface Recorded { key: string; record: UploadRecord }

/**
 * ⚠️ ONE SYNCHRONOUS BLOCK (§7.5): read this browser's list, remove each copy whose content still matches its record's
 * fingerprint, write the list back, and drop those records. Nothing awaits between the read and the write, so a project
 * another tab writes meanwhile is never lost. A copy that no longer matches stays, and its record is dropped: it is a
 * candidate again (R1, I6). An unreadable list is left as it is, and so are the records of the projects it would have
 * held: their copies were never compared (N6). A hold's record is still decided on its own fingerprint. Returns how many
 * copies went.
 */
function removeMatchingCopies(s: Storage, uid: string, found: Recorded[], now: Date): number {
  let removed = 0;
  const projectKeys = found.filter((f) => !f.key.startsWith('hold:'));
  const list = projectKeys.length > 0 ? readBrowserProjects(s) : [];
  if (list && projectKeys.length > 0) {
    const fpOf = new Map(projectKeys.map((f) => [f.key, f.record.fp]));
    const kept = list.filter((p) => {
      const id = p && typeof p === 'object' ? (p as { id?: unknown }).id : undefined;
      if (typeof id !== 'string' || !fpOf.has(id) || projectFingerprint(p as object) !== fpOf.get(id)) return true;
      removed += 1;
      return false;
    });
    if (removed > 0) s.setItem(STORAGE_KEYS.projects, JSON.stringify(kept));
  }
  for (const f of found) {
    if (f.key.startsWith('hold:')) {
      const heldId = f.key.slice('hold:'.length);
      const hold = readHolds(s, uid).find((x) => x.heldId === heldId);
      if (hold && projectFingerprint(hold.project as object) === f.record.fp) { removeHold(s, uid, heldId); removed += 1; }
    } else if (list === null) {
      // N6: this browser's list could not be read, so its copy was never compared. The record stays, for a later pass.
      continue;
    }
    removeUploadRecord(s, uid, f.key);
  }
  if (removed > 0) {
    const line = readJson<{ n?: number }>(s, ACCT.movedLine, {});
    s.setItem(ACCT.movedLine, JSON.stringify({ n: (line.n ?? 0) + removed, at: now.toISOString().slice(0, 10) }));
  }
  return removed;
}

/** What the server says of one recorded id, within the bound; `unknown` when it cannot say. */
async function answerFor(uid: string, repository: Repository, accountId: string): Promise<'exists' | 'absent' | 'unknown'> {
  try {
    const answer = await raceSession(uid, repository.existsOnServer(accountId), CLOSE_WAIT_MS);
    // B5: a refused read of a document whose create from this page has not settled is not "absent".
    return answer === 'absent' && unsettledCreates.has(accountId) ? 'unknown' : answer;
  } catch (err) {
    if (err instanceof SessionEndedError) throw err;
    return 'unknown';
  }
}

export interface CloseDeps { uid: string; repository: Repository; storage?: Storage; now?: () => Date }

/**
 * The result screen's Close, without Keep (§7.5): for each moved item, a server read of its account id within 10 s.
 * No answer → the copy and the record stay. Absent → the record is dropped and the copy stays. There → in one
 * synchronous block, the copy is removed on a fingerprint match. Returns how many copies went.
 */
export function closeMove(moved: MovedItem[], deps: CloseDeps): Promise<number> {
  const s = deps.storage ?? localStorage;
  const now = deps.now ?? (() => new Date());
  return withAccountLock(deps.uid, async () => {
    const there: Recorded[] = [];
    for (const m of moved) {
      const record = readUploadRecord(s, deps.uid, m.key);
      if (!record || record.accountId !== m.accountId) continue;
      const answer = await answerFor(deps.uid, deps.repository, m.accountId);
      if (answer === 'exists') there.push({ key: m.key, record });
      else if (answer === 'absent') removeUploadRecord(s, deps.uid, m.key);
    }
    return removeMatchingCopies(s, deps.uid, there, now());
  });
}

/**
 * Keep (§7.5): each moved record becomes `kept`, with the fingerprint the move SENT, so an edit made since makes the copy
 * a candidate again. If storage refuses, the `moved` record is removed and the copy stays: it is then recognised as an
 * earlier upload (§7.6 b) and neither offered nor counted (C10). Removes nothing. Returns how many storage refused, for
 * the result screen's B.1 line.
 */
export function keepMove(moved: MovedItem[], deps: { uid: string; storage?: Storage; now?: () => Date }): number {
  const s = deps.storage ?? localStorage;
  const now = deps.now ?? (() => new Date());
  let refused = 0;
  for (const m of moved) {
    const kept = writeUploadRecord(s, deps.uid, m.key, { accountId: m.accountId, at: now().toISOString(), fp: m.fp, state: 'kept', name: m.name });
    if (!kept) { removeUploadRecord(s, deps.uid, m.key); refused += 1; }
  }
  return refused;
}

/** Every upload record of this account in this browser. */
function recordsOf(s: Storage, uid: string): Recorded[] {
  const prefix = uploadKey(uid, '');
  const out: Recorded[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (!k || !k.startsWith(prefix)) continue;
    const key = k.slice(prefix.length);
    const record = readUploadRecord(s, uid, key);
    if (record) out.push({ key, record });
  }
  return out;
}

/** Whether the item a record names may still be in this browser: an unreadable list counts as "it may" (N6). */
function copyExists(s: Storage, uid: string, key: string): boolean {
  if (key.startsWith('hold:')) return readHolds(s, uid).some((h) => h.heldId === key.slice('hold:'.length));
  const list = readBrowserProjects(s);
  if (list === null) return true;
  return list.some((p) => !!p && typeof p === 'object' && (p as { id?: unknown }).id === key);
}

/**
 * The settle's record pass (§7.5), under the lock, after the Terms check: resolves what a page that died, or a Close that
 * had no answer, left. `pending` + exists → the prefs entry again, confirmed from the server, then the copy removed on a
 * fingerprint match (no result screen, D21, I6). `pending` + absent → the record dropped. `moved` → as Close. `kept` with
 * no copy → removed (P5). Any `unknown` answer leaves the record for the next settle.
 */
export function settleRecordPass(deps: CloseDeps): Promise<number> {
  const s = deps.storage ?? localStorage;
  const now = deps.now ?? (() => new Date());
  return withAccountLock(deps.uid, async () => {
    const there: Recorded[] = [];
    for (const r of recordsOf(s, deps.uid)) {
      if (r.record.state === 'kept') {
        if (!copyExists(s, deps.uid, r.key)) removeUploadRecord(s, deps.uid, r.key);
        continue;
      }
      const answer = await answerFor(deps.uid, deps.repository, r.record.accountId);
      if (answer === 'absent') { removeUploadRecord(s, deps.uid, r.key); continue; }
      if (answer !== 'exists') continue;
      if (r.record.state === 'pending' && !(await completePending(s, deps, r))) continue;
      there.push(r);
    }
    return removeMatchingCopies(s, deps.uid, there, now());
  });
}

/** A `pending` record whose project exists: its prefs entry again, then confirmed from the server (§7.5). */
async function completePending(s: Storage, deps: CloseDeps, r: Recorded): Promise<boolean> {
  // N6: with this browser's list unreadable, the copy's colour and archive cannot be read, and writing the entry from
  // nothing would clear what step 5 may already have written. The record stays `pending`, for a later pass.
  if (!r.key.startsWith('hold:') && readBrowserProjects(s) === null) return false;
  const found = readItem(s, deps.uid, r.key.startsWith('hold:')
    ? { kind: 'hold', heldId: r.key.slice('hold:'.length), name: r.record.name }
    : { kind: 'browser', browserId: r.key, name: r.record.name });
  // M5g: with the copy gone, step 5 runs for the order only; a patch from nothing would delete the colour and archive
  // step 5 may already have written (`null` → `deleteField()`). The record then goes: there is nothing to remove.
  const p = found ? (found.project as Partial<Project>) : null;
  try {
    await raceSession(deps.uid, deps.repository.writeMovedPrefs(r.record.accountId, p ? { color: p.color, archived: p.archived } : null), CLOSE_WAIT_MS);
  } catch (err) {
    if (err instanceof SessionEndedError) throw err;
    return false;
  }
  return (await answerFor(deps.uid, deps.repository, r.record.accountId)) === 'exists';
}

// ── The candidates, read for this account (§7.6) ───────────────────────────────────────────────────────────────────

/** Every upload record in this browser, of every account (the exclusions apply a `pending` of ANY account, K4). */
function allRecords(s: Storage): CandidateInput['records'] {
  const out: CandidateInput['records'] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i) ?? '';
    if (!k.startsWith(ACCT_PREFIX.upload)) continue;
    const rest = k.slice(ACCT_PREFIX.upload.length);
    const cut = rest.indexOf(':');
    if (cut <= 0) continue;
    const uid = rest.slice(0, cut);
    const key = rest.slice(cut + 1);
    const r = readUploadRecord(s, uid, key);
    if (r) out.push({ uid, key, state: r.state, fp: r.fp });
  }
  return out;
}

export function readDismissed(s: Storage, uid: string): Set<string> {
  const v = readJson<unknown>(s, dismissedKey(uid), []);
  return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
}

/** "Don't show again for these": per account; they stay in "Review…" (contract §7.2). */
export function dismissCandidates(s: Storage, uid: string, keys: string[]): void {
  const next = new Set([...readDismissed(s, uid), ...keys]);
  try { s.setItem(dismissedKey(uid), JSON.stringify([...next])); } catch { /* quota: the line stays */ }
}

/**
 * This account's candidates, against the account's rows read from the server. A hold recognised as landed (c) has its
 * key removed here (B15). The workspace id is read, never created.
 */
export async function loadCandidates(uid: string, repository: Repository, s: Storage = localStorage): Promise<Candidates> {
  const rows = await raceSession(uid, repository.readMoveRows());
  const { candidates, landedHolds } = buildCandidates({
    uid,
    browserProjects: readBrowserProjects(s),
    holds: readHolds(s, uid),
    records: allRecords(s),
    rows,
    me: { originRef: getOriginRef() || null, workspaceId: s.getItem(WORKSPACE_KEY) },
    dismissed: readDismissed(s, uid),
  });
  for (const heldId of landedHolds) removeHold(s, uid, heldId);
  return candidates;
}
