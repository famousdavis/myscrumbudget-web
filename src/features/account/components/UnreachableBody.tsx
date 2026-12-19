// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { TRY_AGAIN, unreachableText } from '@/lib/spert-account';
import { APP_WORDS } from '../lib/words';
import { Segments } from './Segments';

/**
 * §9.4 / I11 (the SPEC's §6.2): a first load that failed. "Couldn't reach your account. MyScrumBudget™ will keep trying."
 * with Try again. The caller retries by itself (every 15 s and on `online`), so "will keep trying" is true (R3). Never an
 * empty list, never the Welcome panel, and nothing that writes is reachable while this shows.
 */
export function UnreachableBody({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="sf-below" data-sf="unreachable" role="alert">
      <p className="text-sm text-zinc-700 dark:text-zinc-300">
        <Segments value={unreachableText(APP_WORDS)} />
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
      >
        {TRY_AGAIN}
      </button>
    </div>
  );
}
