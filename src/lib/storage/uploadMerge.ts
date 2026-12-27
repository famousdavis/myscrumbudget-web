// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * What an upload may write to the account's settings document (v0.49.3).
 *
 * Until v0.49.2 an upload wrote this browser's rates, holidays, thresholds,
 * discount rate and team pool over the account's. A browser that had never
 * saved any of them replaced the account's with the app's defaults and an empty
 * pool. Now the account keeps what is its own, and the upload adds only the
 * people its projects use and a rate for any of their roles that has none.
 *
 * Pure, and it reads the RAW document, never `getSettings()`: that fills in the
 * defaults, so an absent field could not be told from a saved one.
 */

import type { AppState, LaborRate, PoolMember, Settings } from '@/types/domain';
import { DEFAULT_SETTINGS } from './localStorage';

export interface UploadMerge {
  /** Only the fields to write; empty when the account already has everything. */
  fields: Partial<Settings> & { teamPool?: PoolMember[] };
  /** The account's team pool as it stands after the write. */
  pool: PoolMember[];
  /** Ids this upload put in the pool, so a second pass still covers their roles. */
  putIn: string[];
}

/** The account holds something this app did not write. Nothing is overwritten; the upload stops. */
export class AccountShapeError extends Error {
  constructor(field: string) {
    super(`The account's ${field} has an unexpected shape`);
    this.name = 'AccountShapeError';
  }
}

const isPlainObject = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The whole of the shape check, on purpose. Entries are not checked and a
 * missing threshold is fine: an account last saved before v0.27.0 has none for
 * violet, and the app's strict validator would lock that person out.
 */
const EXPECTED_SHAPE: Record<keyof Settings | 'teamPool', (v: unknown) => boolean> = {
  laborRates: Array.isArray,
  holidays: Array.isArray,
  teamPool: Array.isArray,
  trafficLightThresholds: isPlainObject,
  discountRateAnnual: (v) => typeof v === 'number',
};

function assertExpectedShape(account: Record<string, unknown>): void {
  for (const [field, matches] of Object.entries(EXPECTED_SHAPE)) {
    if (account[field] !== undefined && !matches(account[field])) throw new AccountShapeError(field);
  }
}

/** Everyone assigned in one of `state`'s projects, in any of its reforecasts. Also the one-project export's rule. */
export function peopleUsed(state: AppState): Set<string> {
  return new Set(state.projects.flatMap((project) =>
    project.reforecasts.flatMap((rf) => (rf.assignments ?? []).map((a) => a.poolMemberId))));
}

/** Each of these the account does not have, from this browser. */
function absentFields(account: Record<string, unknown>, browser: Settings): Partial<Settings> {
  const names = ['discountRateAnnual', 'holidays', 'trafficLightThresholds'] as const;
  return Object.fromEntries(names
    .filter((name) => account[name] === undefined && browser[name] !== undefined)
    .map((name) => [name, browser[name]]));
}

function mergePool(accountPool: PoolMember[], state: AppState, used: Set<string>) {
  // An empty pool takes this browser's whole; any other, only the people needed.
  const wanted = accountPool.length === 0
    ? state.teamPool
    : state.teamPool.filter((m) => used.has(m.id));
  const ids = new Set(accountPool.map((m) => m.id));
  const added = wanted.filter((m) => !ids.has(m.id));
  return { pool: added.length > 0 ? [...accountPool, ...added] : accountPool, added };
}

/** The rates to start from, and whether they are this browser's and so have to be written. */
function startingRates(account: Record<string, unknown>, inUse: boolean, browserRates: LaborRate[]) {
  const own = account.laborRates as LaborRate[] | undefined;
  if (own && own.length > 0) return { rates: own, taken: false };
  if (own === undefined && inUse) return { rates: DEFAULT_SETTINGS.laborRates, taken: false };
  return { rates: browserRates, taken: own === undefined || browserRates.length > 0 };
}

/** `rates`, plus this browser's first rate for each role that has none (`===`, as `getHourlyRate`). */
function withMissingRates(rates: LaborRate[], roles: string[], browserRates: LaborRate[]): LaborRate[] {
  const next = [...rates];
  for (const role of roles) {
    if (next.some((r) => r.role === role)) continue;
    const mine = browserRates.find((r) => r.role === role);
    if (mine) next.push(mine);
  }
  return next.length > rates.length ? next : rates;
}

/**
 * @param account the raw settings document, `{}` when there is none
 * @param putInBefore ids an earlier pass of the same upload put in the pool
 */
export function mergeUploadIntoAccount(
  account: Record<string, unknown>,
  state: AppState,
  putInBefore: readonly string[] = [],
): UploadMerge {
  assertExpectedShape(account);
  const accountPool = (account.teamPool ?? []) as PoolMember[];
  // ⚠️ An account with people but no saved settings is PRICED WITH THE DEFAULTS
  // today, so for it an absent field is a value of its own. Writing this
  // browser's there would change what its existing projects cost.
  const inUse = accountPool.length > 0;
  const fields: UploadMerge['fields'] = inUse ? {} : absentFields(account, state.settings);

  const used = peopleUsed(state);
  const { pool, added } = mergePool(accountPool, state, used);
  if (added.length > 0) fields.teamPool = pool;

  // ⚠️ The roles are read from the pool AFTER the merge. The same person can
  // hold another role in the account, and that is the role they will be priced
  // at; and someone already there can hold a role the account has no rate for.
  const putIn = [...putInBefore, ...added.map((m) => m.id)];
  const counted = new Set([...used, ...putIn]);
  const roles = pool.filter((m) => counted.has(m.id)).map((m) => m.role);
  const { rates, taken } = startingRates(account, inUse, state.settings.laborRates);
  const complete = withMissingRates(rates, roles, state.settings.laborRates);
  if (taken || complete !== rates) fields.laborRates = complete;

  return { fields, pool, putIn };
}
