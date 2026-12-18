// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Auth's first report at this page's load decides what the boot set aside (the SPEC's §4.4; B3; C4), once.
 *
 * The account's emptiness is NOT read here: the fill is a transaction that writes only when the account's Export
 * Attribution is still empty, so the check and the write are one step and nothing can land between them. A user whose
 * Terms check ends the session is decided with no fill (`fill` omitted): the value goes neither to the account nor back
 * to this browser, as v0.49.3's sign-out of that user would have removed it (T12's reference).
 */
import { decideFirstReport, type Attribution, type FirstReportDecision } from './boot';

let decidedThisPage = false;

export type FillAccountAttribution = (uid: string, value: Attribution) => Promise<unknown>;

export function runFirstReport(
  user: { uid: string } | null,
  s: Storage,
  fill?: FillAccountAttribution,
): FirstReportDecision | null {
  if (decidedThisPage) return null;
  decidedThisPage = true;
  let d: FirstReportDecision;
  try {
    d = decideFirstReport(user, { restore: user !== null, accountAttribution: null }, s);
  } catch {
    return null;
  }
  if (user && d.fillAccountAttribution && fill) {
    fill(user.uid, d.fillAccountAttribution).catch((e: unknown) => {
      console.warn('[firstReport] Export Attribution fill failed:', e instanceof Error ? e.name : 'unknown');
    });
  }
  return d;
}

/** Test-only. */
export function resetFirstReportForTests(): void {
  decidedThisPage = false;
}
