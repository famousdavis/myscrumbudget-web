// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Settings } from '@/types/domain';
import { useRepository } from '@/components/RepositoryProvider';
import { useToast } from '@/components/Toast';
import { describeStorageError } from '@/lib/storage/localStorage';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { ensureOriginRef, appendToChangeLog } from '@/lib/storage/fingerprint';
import { cascadeRoleRename } from '@/features/settings/lib/cascadeRoleRename';
import type { RoleRenameRequest } from '@/features/settings/components/RateTable';
import { useSettings } from '@/features/settings/hooks/useSettings';
import { SettingsForm } from '@/features/settings/components/SettingsForm';
import { RateTable } from '@/features/settings/components/RateTable';
import { HolidayTable } from '@/features/settings/components/HolidayTable';
import { ThresholdSettings } from '@/features/settings/components/ThresholdSettings';
import { DataPortability } from '@/features/settings/components/DataPortability';
import { ExportAttribution } from '@/features/settings/components/ExportAttribution';
import { CloudStorageSection } from '@/features/settings/components/CloudStorageSection';
import { LocalStorageWarningToggle } from '@/features/settings/components/LocalStorageWarningToggle';
import { Skeleton } from '@/components/Skeleton';
import { HeadingRow } from '@/components/HeadingRow';
import { trackSave } from '@/lib/storage/pendingSaveRegistry';
import { UnreachableBody } from '@/features/account/components/UnreachableBody';

export default function SettingsPage() {
  const { settings, loading, loadState, retryLoad, updateSettings, flush } = useSettings();
  const { repository } = useRepository();
  const { addToast } = useToast();
  const [renameError, setRenameError] = useState<string | null>(null);

  useEffect(() => () => { flush(); }, [flush]);

  /**
   * Rename a labor-rate role and move every pool member holding it, as ONE write.
   *
   * ⚠️ THE READ-MODIFY-WRITE IS AGAINST STORAGE, NOT AGAINST HOOK STATE, and that is
   * the whole shape of this handler. Two debounced writes lose this change on the
   * happy path: leave Settings inside the 500 ms window and the Team page's fresh
   * `useTeamPool` reads pre-cascade storage, then the next pool edit persists that
   * stale array over the cascade — no error, no toast. In local mode that is certain,
   * because `localStorage.ts` holds no `cloudSyncBus` reference and nothing tells the
   * stale hook to re-read.
   */
  const handleRenameRole = useCallback(
    async ({ index, oldRole, newRole, hourlyRate }: RoleRenameRequest): Promise<boolean> => {
      setRenameError(null);
      try {
        // ⚠️ STEP 1 — flush FIRST, and the precondition is measured, not assumed. A
        // pending debounced `saveSettings` carries the whole Settings object and its
        // mergeFields cover `laborRates` but NOT `teamPool`; landing after the atomic
        // write it reverts the rates only and orphans everyone.
        //
        // Since v0.49.2, `updateSettings` computes the edit from a ref and hands it to
        // `persist` at once, outside any `setState` updater, so `updateSettings(...);
        // await flush();` in one handler does write the edit. Until v0.49.2 `persist`
        // sat inside the updater, a same-tick flush found nothing pending, and it
        // returned a RESOLVED PROMISE having written nothing — a silent no-op that
        // reported success. This call site flushes a mutation from an earlier event,
        // which was safe then and is now.
        await flush();

        const [storedSettings, storedPool] = await Promise.all([
          repository.getSettings(),
          repository.getTeamPool(),
        ]);

        // ⚠️ STEP 2 — verify against STORED state before writing anything. `RateTable`
        // is index-addressed and nothing resets its `editingIndex` when `rates` change
        // underneath it. PR A judged that window acceptable because the blast radius was
        // a single settings row; with a cascade it becomes every holder of a DIFFERENT
        // role, which is a different decision.
        if (storedSettings.laborRates[index]?.role !== oldRole) {
          setRenameError(
            'The labor rates changed while you were editing. Nothing was saved — reopen the row and try again.',
          );
          return false;
        }

        // ⚠️ STEP 3 — build BOTH next objects from the STORED values, never from hook
        // state. Building from `settings` here would reproduce the very stale-whole-array
        // mechanism this handler exists to remove, with a shorter window and an identical
        // shape.
        const nextSettings: Settings = {
          ...storedSettings,
          laborRates: storedSettings.laborRates.map((r, i) =>
            i === index ? { role: newRole, hourlyRate } : r,
          ),
        };
        const { pool: nextPool, renamed, archivedRenamed } =
          cascadeRoleRename(storedPool, oldRole, newRole);

        await trackSave(repository.saveSettingsAndTeamPool(nextSettings, nextPool));

        // Only after BOTH halves are durable. The hook's state is now stale because this
        // write bypassed `updateSettings`; the settings emit is what refreshes the table.
        cloudSyncBus.emit('settings');
        cloudSyncBus.emit('teamPool');
        ensureOriginRef();
        appendToChangeLog({ op: 'update', entity: 'pool-member', count: renamed });
        addToast(
          renamed === 0
            ? `Renamed to "${newRole}". No team members held the old role.`
            : `Renamed to "${newRole}" for ${renamed} team member${renamed === 1 ? '' : 's'}` +
              `${archivedRenamed > 0 ? ` (${archivedRenamed} archived)` : ''}.`,
          'success',
        );
        return true;
      } catch (err) {
        console.error('[settings] role rename failed:', err);
        setRenameError('Could not save the rename. Nothing was changed — please try again.');
        addToast('Could not save the rename. Nothing was changed.', 'error');
        return false;
      }
    },
    [addToast, flush, repository],
  );

  /**
   * How many pool members would hold a role with no rate if row `index` were removed.
   *
   * ⚠️ NOT "members holding this name". Legacy data holds exact duplicate rate rows, so
   * deleting one twin leaves every holder with a rate and orphans nobody.
   */
  const countOrphansIfDeleted = useCallback(
    async (index: number): Promise<number> => {
      // ⚠️ v0.38.0: these reads can now throw on unreadable storage, and there is
      // no honest number to return. 0 would claim "nobody is orphaned" on the
      // strength of a read that failed. NaN reaches the dialog and renders
      // literally — `RateTable:457` branches on `orphanCount === 0`, so NaN takes
      // the warning arm and the user is shown "NaN team members would be left
      // with no rate". So this toasts and RETHROWS, and `requestDelete` declines
      // to open the dialog at all: the delete is refused, with a stated reason,
      // rather than offered on the basis of a check that did not happen.
      let storedSettings, storedPool;
      try {
        [storedSettings, storedPool] = await Promise.all([
          repository.getSettings(),
          repository.getTeamPool(),
        ]);
      } catch (err) {
        addToast(
          describeStorageError(err, 'Could not check for affected team members.'),
          'error',
        );
        throw err;
      }
      const remaining = storedSettings.laborRates.filter((_, i) => i !== index);
      return storedPool.filter((m) => !remaining.some((r) => r.role === m.role)).length;
    },
    [addToast, repository],
  );

  // ⚠️ v0.38.0: `settings` stays null when the stored blob cannot be read, and
  // that is now a PERMANENT state rather than a tick of the fetch. Falling
  // through to the skeleton below would leave this page loading forever with
  // nothing said — a silent failure, which is exactly what this release exists
  // to remove. Loading and unreadable are separated here BECAUSE they stopped
  // being the same thing; before v0.38.0 an unreadable blob silently became
  // DEFAULT_SETTINGS and this branch was unreachable with `loading` false.
  // FRAME26 (v0.45.0): Settings' body is capped (exception X4), so every state returns the heading row and its body as
  // DIRECT children of `main` (a fragment): the stylesheet caps every child of `main` except the heading row.
  // ⚠️ v0.49.1: the panel used to say an import "will restore them". An import
  // restores unreadable settings only under "Replace with imported" (the
  // preview defaults to Keep here), so the panel now names that choice.
  if (!loading && !settings) {
    return (
      <>
        <HeadingRow>Settings</HeadingRow>
        <div className="sf-below">
          <p className="max-w-prose rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
            Your saved settings could not be read, so they are not shown here and
            cannot be edited — this avoids overwriting them with defaults. Nothing
            has been changed. To replace them, import a previous export from the
            Projects page and choose “Replace with imported” for Settings.
          </p>
        </div>
      </>
    );
  }

  // v0.50.0 (§6.2): the first load failed; nothing that writes settings is shown, and the hook keeps trying.
  if (loadState === 'unreachable') {
    return (
      <>
        <HeadingRow>Settings</HeadingRow>
        <UnreachableBody onRetry={() => { void retryLoad(); }} />
      </>
    );
  }

  if (loading || !settings) {
    return (
      <>
        <HeadingRow>Settings</HeadingRow>
        <div className="sf-below space-y-8">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-48 w-full" />
        </div>
      </>
    );
  }

  return (
    <>
      <HeadingRow>Settings</HeadingRow>
      <div className="sf-below space-y-8">
        <SettingsForm settings={settings} onUpdate={updateSettings} />
        <hr className="border-zinc-200 dark:border-zinc-800" />
        <RateTable
          rates={settings.laborRates}
          onUpdate={updateSettings}
          onRenameRole={handleRenameRole}
          countOrphansIfDeleted={countOrphansIfDeleted}
        />
        {renameError && (
          <p className="mt-2 text-sm text-red-600 dark:text-red-400" role="alert">
            {renameError}
          </p>
        )}
        <hr className="border-zinc-200 dark:border-zinc-800" />
        <HolidayTable holidays={settings.holidays} onUpdate={updateSettings} />
        <hr className="border-zinc-200 dark:border-zinc-800" />
        <ThresholdSettings
          amberPercent={settings.trafficLightThresholds.amberPercent}
          redPercent={settings.trafficLightThresholds.redPercent}
          violetPercent={settings.trafficLightThresholds.violetPercent}
          onUpdate={updateSettings}
        />
        <hr className="border-zinc-200 dark:border-zinc-800" />
        <div>
          <h3 className="mb-3 text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Notifications
          </h3>
          <LocalStorageWarningToggle />
        </div>
        <hr className="border-zinc-200 dark:border-zinc-800" />
        <CloudStorageSection />
        <hr className="border-zinc-200 dark:border-zinc-800" />
        <ExportAttribution />
        <hr className="border-zinc-200 dark:border-zinc-800" />
        <DataPortability />
      </div>
    </>
  );
}
