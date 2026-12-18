// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * T12 (ACCOUNT-CONTRACT §14; the SPEC's §4.1, §4.4, C4, C9): the boot phase and auth's first report, on every stored
 * state captured from the releases that wrote one.
 *
 * Fixtures (`fixtures/t12/`), each captured by that release's own code in jsdom from a synthetic export:
 * - `t12/`: 93 states, v0.21.0 to v0.49.3 (Pilot-ACCT-MSB Step 1, probes/t12);
 * - `step1b-D/`: 8 states, v0.49.3 and v0.36.15 (Step 1b, probe D), among them B3's cloud-session-log states A1, A2,
 *   C1 and C2;
 * - `mig/`: 3 states run through the migrations;
 * - and one synthetic signed-out state with an attribution.
 *
 * `reference-218482c.json` holds, for each state and each first report (no user, ada, bob), the sha256 of v0.49.3's
 * signed-out export (after that person's v0.49.3 sign-out, for a user), computed by 218482c's own code before any
 * v0.50.0 change (the generator is in the build's evidence). The property: v0.50.0's signed-out export, at this load
 * and at the next, equals v0.49.3's, and the three stores are byte-identical to the captured ones.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import nodePath from 'node:path';
import { createHash } from 'node:crypto';
import { createLocalStorageRepository } from '@/lib/storage/localStorage';
import { runBoot, decideFirstReport, classifyOldMode } from '../lib/boot';
import { ACCT, LEGACY, sessionKey } from '../lib/keys';

const DIR = nodePath.join(process.cwd(), 'src/features/account/__tests__/fixtures/t12');
const WS = '11111111-2222-4333-8444-555555555555';
const TOS = '10-05-2026';
type Ls = Record<string, string>;

function seed(ls: Ls) {
  localStorage.clear();
  sessionStorage.clear();
  for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v);
}
function snap(): Ls {
  const o: Ls = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    o[k] = localStorage.getItem(k)!;
  }
  return o;
}
const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function exportHash(): Promise<string> {
  try {
    return sha(await createLocalStorageRepository().exportAll());
  } catch (e) {
    return sha({ __threw: String((e as Error)?.name) });
  }
}

function loadFixtures(): { file: string; ls: Ls }[] {
  const fxs: { file: string; ls: Ls }[] = [];
  for (const sub of ['t12', 'step1b-D', 'mig']) {
    for (const f of fs.readdirSync(nodePath.join(DIR, sub)).filter((x) => x.endsWith('.json')).sort()) {
      fxs.push({ file: `${sub}/${f}`, ls: JSON.parse(fs.readFileSync(nodePath.join(DIR, sub, f), 'utf8')).localStorage ?? {} });
    }
  }
  fxs.push({
    file: 'synthetic-signed-out-attribution',
    ls: { 'msb-workspace-id': WS, 'msb:exportAttribution': '{"name":"Who","id":"W"}', 'msb:changeLog': '[]', 'msb:originRef': WS },
  });
  return fxs;
}
const REF: Record<string, Record<string, string>> = JSON.parse(fs.readFileSync(nodePath.join(DIR, 'reference-218482c.json'), 'utf8')).exports;

/** One captured state, one first report: boot, decide, export at this load and the next. */
async function runOne(fx: { file: string; ls: Ls }, arm: 'ada' | 'bob' | null): Promise<{ filled: boolean; bad: string[] }> {
  const bad: string[] = [];
  seed(fx.ls);
  const boot = runBoot(localStorage);
  const dec = decideFirstReport(arm ? { uid: arm } : null, { restore: true, accountAttribution: null }, localStorage);
  const filled = dec.fillAccountAttribution !== null;
  if (filled && boot.setAside?.oldMode !== 'cloud') bad.push(`${fx.file}/${arm}: filled from ${boot.setAside?.oldMode}`);
  const e1 = await exportHash();
  const later = runBoot(localStorage);
  const e2 = await exportHash();
  const ref = REF[fx.file]?.[arm ?? 'none'];
  const own = ['msb:projects', 'msb:settings', 'msb:teamPool'].every((k) => (localStorage.getItem(k) ?? null) === (fx.ls[k] ?? null));
  if (ref === undefined || e1 !== ref || e2 !== ref || !own || later.ran) bad.push(`${fx.file}/${arm ?? 'none'}`);
  return { filled, bad };
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('T12: every captured state, every first report', () => {
  it('a signed-out export equals v0.49.3\'s at this load and the next, and the three stores are unchanged', async () => {
    const fxs = loadFixtures();
    const bad: string[] = [];
    let runs = 0;
    let fills = 0;
    for (const fx of fxs) {
      for (const arm of [null, 'ada', 'bob'] as const) {
        runs++;
        const r = await runOne(fx, arm);
        if (r.filled) fills++;
        bad.push(...r.bad);
      }
    }
    expect(fxs.length).toBe(105);
    expect(runs).toBe(315);
    expect(bad).toEqual([]);
    expect(fills, 'only states whose old mode was cloud fill an account value').toBeGreaterThan(0);
  });

  it('the boot runs once: the later load writes no record and runs no first-report decision', () => {
    for (const fx of loadFixtures()) {
      seed(fx.ls);
      expect(runBoot(localStorage).ran, fx.file).toBe(true);
      const before = snap();
      const later = runBoot(localStorage);
      expect(later.ran, fx.file).toBe(false);
      const after = snap();
      for (const k of Object.keys(after)) expect(after[k], `${fx.file} ${k}`).toBe(before[k]);
    }
  });

  it('nothing unidentified is deleted: every non-retired key the boot did not set aside is byte-identical (I1)', () => {
    const touched = new Set<string>([LEGACY.attribution, 'msb:changeLog', 'msb:originRef']);
    for (const fx of loadFixtures()) {
      seed(fx.ls);
      runBoot(localStorage);
      const after = snap();
      for (const [k, v] of Object.entries(fx.ls)) {
        if (touched.has(k)) continue;
        expect(after[k], `${fx.file} ${k}`).toBe(v);
      }
    }
  });
});

describe('B18: the old mode', () => {
  it('a stored acceptance with no mode key, or the mode local, is local-signed-in', () => {
    seed({ spert_tos_accepted_version: TOS });
    expect(classifyOldMode(localStorage)).toBe('local-signed-in');
    seed({ spert_tos_accepted_version: TOS, 'msb:storageMode': 'local' });
    expect(classifyOldMode(localStorage)).toBe('local-signed-in');
    seed({ spert_tos_accepted_version: TOS, 'msb:storageMode': 'cloud' });
    expect(classifyOldMode(localStorage)).toBe('cloud');
    seed({ 'msb:storageMode': 'local' });
    expect(classifyOldMode(localStorage)).toBe('signed-out');
    seed({});
    expect(classifyOldMode(localStorage)).toBe('signed-out');
  });

  it('the hint is written on the live signal only', () => {
    seed({ spert_tos_accepted_version: '01-01-2020' });
    runBoot(localStorage);
    expect(localStorage.getItem(ACCT.hint)).toBe('1');
    seed({ 'msb:storageMode': 'cloud' });
    runBoot(localStorage);
    expect(localStorage.getItem(ACCT.hint)).toBe('1');
    seed({ 'msb:storageMode': 'local', 'msb:exportAttribution': '{"name":"A","id":"1"}' });
    runBoot(localStorage);
    expect(localStorage.getItem(ACCT.hint)).toBeNull();
  });
});

describe('B3: a cloud session\'s log', () => {
  const A1 = 'step1b-D/v0.49.3-218482c_A1-cloud.json';
  const fx = () => loadFixtures().find((f) => f.file === A1)!;

  it('restored as ada, the cloud-mode log becomes ada\'s session log and the browser\'s starts afresh', () => {
    seed(fx().ls);
    const log = fx().ls['msb:changeLog'];
    expect(log, 'precondition: the captured state has a cloud-session log').toBeTruthy();
    runBoot(localStorage);
    const dec = decideFirstReport({ uid: 'ada' }, { restore: true, accountAttribution: null }, localStorage);
    expect(dec.sessionLogFor).toBe('ada');
    expect(localStorage.getItem(sessionKey('ada'))).toBe(log);
    expect(localStorage.getItem('msb:changeLog')).toBeNull();
    expect(localStorage.getItem('msb:originRef')).toBeNull();
  });

  it('with no user, the same log goes back to this browser, unchanged', () => {
    seed(fx().ls);
    runBoot(localStorage);
    decideFirstReport(null, { restore: false, accountAttribution: null }, localStorage);
    expect(localStorage.getItem('msb:changeLog')).toBe(fx().ls['msb:changeLog']);
    expect(localStorage.getItem('msb:originRef')).toBe(fx().ls['msb:originRef']);
    expect(localStorage.getItem(ACCT.fromSession)).toBeNull();
  });
});

describe('C4: the attribution fills an empty account value only from a cloud-mode store, at a restore with the hint', () => {
  const C = '{"name":"C","id":"C-1"}';
  const BOB = '{"name":"Bob","id":"B-1"}';
  const cases: [string, Ls, boolean][] = [
    ['local-signed-in (no mode), C typed it', { 'msb-workspace-id': WS, spert_tos_accepted_version: TOS, 'msb:exportAttribution': C, 'msb:originRef': WS }, false],
    ['local-signed-in (mode local), C typed it', { 'msb-workspace-id': WS, 'msb:storageMode': 'local', spert_tos_accepted_version: TOS, 'msb:exportAttribution': C, 'msb:originRef': WS }, false],
    ['cloud, Bob typed it in his cloud session', { 'msb-workspace-id': WS, 'msb:storageMode': 'cloud', spert_tos_accepted_version: TOS, 'msb:exportAttribution': BOB, 'msb:originRef': 'bob' }, true],
  ];
  for (const [name, ls, fill] of cases) {
    it(name, () => {
      seed(ls);
      runBoot(localStorage);
      const dec = decideFirstReport({ uid: 'bob' }, { restore: true, accountAttribution: null }, localStorage);
      expect(localStorage.getItem(ACCT.attribution), 'never this browser\'s under a reported user').toBeNull();
      if (fill) {
        expect(dec.fillAccountAttribution).toEqual({ name: 'Bob', id: 'B-1' });
      } else {
        expect(dec.fillAccountAttribution).toBeNull();
        expect(dec.discardedAttribution).toBe(true);
      }
    });
  }

  it('an account value already set, a sign-in that is not a restore, or no hint: not filled', () => {
    const ls = cases[2]![1];
    seed(ls);
    runBoot(localStorage);
    expect(decideFirstReport({ uid: 'bob' }, { restore: true, accountAttribution: { name: 'Bobby', id: '' } }, localStorage).fillAccountAttribution).toBeNull();
    seed(ls);
    runBoot(localStorage);
    expect(decideFirstReport({ uid: 'bob' }, { restore: false, accountAttribution: null }, localStorage).fillAccountAttribution).toBeNull();
    seed(ls);
    runBoot(localStorage);
    localStorage.removeItem(ACCT.hint);
    expect(decideFirstReport({ uid: 'bob' }, { restore: true, accountAttribution: null }, localStorage).fillAccountAttribution).toBeNull();
  });

  it('with no user, the attribution goes back as this browser\'s own', () => {
    seed(cases[0]![1]);
    runBoot(localStorage);
    decideFirstReport(null, { restore: false, accountAttribution: null }, localStorage);
    expect(localStorage.getItem(ACCT.attribution)).toBe(C);
  });
});

describe('C9: a refused set-aside record deletes no legacy key', () => {
  const STATES: Record<string, Ls> = {
    cloud: {
      'msb-workspace-id': WS, 'msb:storageMode': 'cloud', spert_tos_accepted_version: TOS, 'msb:hasUploadedToCloud': 'true',
      'msb:exportAttribution': '{"name":"Ada","id":"A-1"}', 'msb:ratesReviewed': '1',
      'msb:changeLog': '[{"op":"add","entity":"project","t":1}]', 'msb:originRef': 'ada',
    },
    'local-signed-in': {
      'msb-workspace-id': WS, spert_tos_accepted_version: TOS,
      'msb:exportAttribution': '{"name":"C","id":"C-1"}', 'msb:ratesReviewed': '1',
      'msb:changeLog': '[{"op":"add","entity":"project","t":1}]', 'msb:originRef': WS,
    },
  };
  const FOUR = [LEGACY.attribution, LEGACY.ratesReviewed, 'msb:changeLog', 'msb:originRef'];
  function quota(match: (k: string) => boolean) {
    const real = Storage.prototype.setItem;
    return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (match(k)) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, k, v);
    });
  }
  for (const [name, ls] of Object.entries(STATES)) {
    for (const which of ['fromSession', 'every msb:acct key'] as const) {
      it(`${name}, quota on ${which}: the later load keeps all four, and the next boot with room holds them`, () => {
        seed(ls);
        const spy = quota((k) => (which === 'fromSession' ? k === ACCT.fromSession : k.startsWith('msb:acct:')));
        const load1 = runBoot(localStorage);
        decideFirstReport({ uid: 'ada' }, { restore: true, accountAttribution: null }, localStorage);
        expect(load1.stored, 'precondition: the record was refused').toBe(false);
        const load2 = runBoot(localStorage);
        expect(load2.ran, 'the next load boots again').toBe(true);
        for (const k of FOUR) expect(localStorage.getItem(k), k).toBe(ls[k]);
        expect(localStorage.getItem(LEGACY.mode)).toBe(ls[LEGACY.mode] ?? null);
        spy.mockRestore();
        const load3 = runBoot(localStorage);
        expect(load3.stored).toBe(true);
        expect(localStorage.getItem(ACCT.fromSession)).not.toBeNull();
        const load4 = runBoot(localStorage);
        expect(load4.laterLoad).toEqual(expect.arrayContaining([LEGACY.attribution, LEGACY.ratesReviewed]));
      });
    }
  }

  it('with room, load 1 holds and load 2 deletes the retired keys (control)', () => {
    seed(STATES.cloud!);
    expect(runBoot(localStorage).stored).toBe(true);
    const later = runBoot(localStorage);
    expect(later.laterLoad).toEqual(expect.arrayContaining([LEGACY.mode, LEGACY.uploaded, LEGACY.attribution, LEGACY.ratesReviewed]));
    expect(localStorage.getItem(ACCT.ratesReviewed)).toBe('1');
  });
});

describe('R-MSB-1: a retired key an old tab writes after the boot is never read, and goes at the next later load', () => {
  it('a mode of cloud written after the boot changes nothing and is deleted', () => {
    seed({ 'msb-workspace-id': WS });
    runBoot(localStorage);
    localStorage.setItem(LEGACY.mode, 'cloud');
    localStorage.setItem(LEGACY.attribution, '{"name":"Old tab","id":"O"}');
    const later = runBoot(localStorage);
    expect(later.ran).toBe(false);
    expect(localStorage.getItem(ACCT.hint)).toBeNull();
    expect(localStorage.getItem(ACCT.attribution)).toBeNull();
    expect(localStorage.getItem(LEGACY.mode)).toBeNull();
    expect(localStorage.getItem(LEGACY.attribution)).toBeNull();
  });
});
