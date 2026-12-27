// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The preview's warning against what the import then does (v0.50.4): one project's export, imported into the workspace
 * it came from with Settings = "Replace with imported".
 *
 * REAL: the hook, both repositories (over jsdom's localStorage and the storing Firestore fake), the export's narrowing,
 * the import and the calculation engine. The warning is checked against the ETC before and after, never against itself.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PoolMember, Project, Settings } from '@/types/domain';
import type { Repository } from '@/lib/storage/repository';

const h = vi.hoisted(() => ({
  fire: null as null | import('@/test/fakeFirestore').FakeFirestore,
  context: { repository: null as unknown, isCloud: false, uid: null as string | null },
}));
vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore } = await import('@/test/fakeFirestore');
  h.fire ??= createFakeFirestore();
  return h.fire.sdk;
});
vi.mock('@/lib/firebase/config', () => ({ db: {}, auth: null, isFirebaseAvailable: false }));
vi.mock('@/components/RepositoryProvider', () => ({ useRepository: () => h.context }));

import { useImportState } from '../useImportState';
import { narrowToProject } from '../../lib/singleProjectExport';
import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import { createLocalStorageRepository } from '@/lib/storage/localStorage';
import { calculateProjectMetrics } from '@/lib/calc';
import { resolveAssignments } from '@/lib/utils/teamResolution';
import { describeLostRates, findLostRates } from '@/lib/utils/importUtils';

const ANN: PoolMember = { id: 'pm-ann', name: 'Ann', role: 'Engineer' };
const ZOE: PoolMember = { id: 'pm-zoe', name: 'Zoe', role: 'Designer' };
const SETTINGS: Settings = {
  discountRateAnnual: 0.04, holidays: [],
  laborRates: [{ role: 'Engineer', hourlyRate: 100 }, { role: 'Designer', hourlyRate: 70 }],
  trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
};

/** One person, full time, for March 2027: 23 working days, 184 hours. */
const project = (id: string, who: PoolMember): Project => ({
  id, name: `Project ${id}`, startDate: '2027-03-01', endDate: '2027-03-31', activeReforecastId: 'rf',
  reforecasts: [{
    id: 'rf', name: 'Baseline', createdAt: '2027-01-01T00:00:00.000Z', reforecastDate: '2027-01-01',
    startDate: '2027-03-01', endDate: '2027-03-31', assignments: [{ id: 'as', poolMemberId: who.id }],
    allocations: [{ memberId: 'as', month: '2027-03', allocation: 1 }],
    productivityWindows: [], actualCost: 0, baselineBudget: 20000,
  }],
});
const ENGINEER = 184 * 100;
const DESIGNER = 184 * 70;

async function etcs(repository: Repository): Promise<Record<string, number>> {
  const all = await repository.exportAll();
  return Object.fromEntries(all.projects.map((p) => [p.id, calculateProjectMetrics(
    p, all.settings, resolveAssignments(p.reforecasts[0].assignments, all.teamPool, p._teamSnapshot),
  ).etc]));
}

/** Exports `exported`, opens the file through the hook, chooses Replace, and hands back the preview and Apply. */
async function openOwnFile(repository: Repository, isCloud: boolean) {
  h.context = { repository, isCloud, uid: isCloud ? 'ada' : null };
  const all = await repository.exportAll();
  const text = JSON.stringify(narrowToProject(all, all.projects.find((p) => p.id === 'exported')!));
  const { result } = renderHook(() => useImportState({ current: null }));
  const file = new File([text], 'one.json', { type: 'application/json' });
  await act(() => result.current.handleFileChange(
    { target: { files: [file], value: '' } } as unknown as React.ChangeEvent<HTMLInputElement>));
  await waitFor(() => expect(result.current.phase.phase).toBe('preview'));
  act(() => result.current.setSettingsDecision('replace'));
  const { phase } = result.current;
  if (phase.phase !== 'preview') throw new Error('no preview');
  return { preview: phase.preview, apply: () => act(() => result.current.runApply()) };
}

beforeEach(() => {
  localStorage.clear();
  h.fire!.reset();
  h.fire!.state.uid = 'ada';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('signed out', () => {
  it('[FAILS-TODAY] the preview warns of the role whose project then drops to $0', async () => {
    localStorage.setItem('msb:version', '"0.16.0"');
    localStorage.setItem('msb:settings', JSON.stringify(SETTINGS));
    localStorage.setItem('msb:teamPool', JSON.stringify([ANN, ZOE]));
    localStorage.setItem('msb:projects', JSON.stringify([project('exported', ANN), project('other', ZOE)]));
    const repository = createLocalStorageRepository();
    expect(await etcs(repository)).toEqual({ exported: ENGINEER, other: DESIGNER });

    const { preview, apply } = await openOwnFile(repository, false);
    const warned = describeLostRates(preview);
    await apply();

    expect(await etcs(repository)).toEqual({ exported: ENGINEER, other: 0 });
    expect(warned).toBe(
      '1 role in your existing projects would lose its rate and be costed at $0: Designer. ' +
        'To keep your rates, choose Keep current.',
    );
  });
});

describe('signed in', () => {
  const CARD = { laborRates: SETTINGS.laborRates, holidays: [], discountRateAnnual: 0.04 };
  const MINE = { owner: 'ada', members: { ada: 'owner' } };
  const BOS = { owner: 'bo', members: { bo: 'owner', ada: 'editor' } };

  function seed(id: string, who: PoolMember, over: Record<string, unknown>) {
    const { id: _, ...fields } = project(id, who);
    void _;
    h.fire!.set(`myscrumbudget_projects/${id}`, {
      ...fields, schemaVersion: 2, createdAt: '2027-01-01T00:00:00.000Z',
      _teamSnapshot: { [who.id]: { name: who.name, role: who.role } }, ...over,
    });
  }

  it.each([
    ["the reader's own, with a card", { ...MINE, _costSnapshot: CARD }, { roles: ['Designer'], onNextEdit: true }, DESIGNER, 0],
    ["the reader's own, with no card", { ...MINE, _costSnapshot: null }, { roles: ['Designer'], onNextEdit: false }, 0, 0],
    ["another person's, with a card", { ...BOS, _costSnapshot: CARD }, { roles: [], onNextEdit: false }, DESIGNER, DESIGNER],
    ["another person's, with no card", { ...BOS, _costSnapshot: null }, { roles: ['Designer'], onNextEdit: false }, 0, 0],
  ])('[FAILS-TODAY] %s: the preview says what happens at Apply and at the next edit', async (_who, over, said, applied, edited) => {
    h.fire!.set('myscrumbudget_settings/ada', {
      ...SETTINGS, teamPool: [ANN, ZOE], schemaVersion: 2, projectPrefsSeed: 1, projectOrder: [],
    });
    seed('exported', ANN, { ...MINE, _costSnapshot: CARD });
    seed('other', ZOE, over);
    const repository = createFirestoreRepository('ada');
    expect((await etcs(repository)).other).toBe(DESIGNER);

    const { preview, apply } = await openOwnFile(repository, true);
    expect(preview.existingOwnership.other).toEqual({ ownerUid: over.owner, role: over.owner === 'ada' ? 'owner' : 'editor' });
    const check = findLostRates(preview);
    await apply();
    const afterApply = (await etcs(repository)).other;
    await repository.saveProject((await repository.getProject('other'))!); // what an edit on the project's page writes
    const afterEdit = (await etcs(repository)).other;

    expect([afterApply, afterEdit]).toEqual([applied, edited]);
    expect(check).toEqual({ status: 'ok', ...said });
  });
});
