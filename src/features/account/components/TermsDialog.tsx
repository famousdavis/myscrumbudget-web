// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { TERMS_ACCEPT, TERMS_CANCEL, TERMS_CHECKBOX, TERMS_TITLE, termsSentence } from '@/lib/spert-account';
import { APP_WORDS } from '@/features/account/lib/words';
import { Segments } from './Segments';
import { CloseIcon } from './CloseIcon';

/**
 * The Terms gate (ACCOUNT-CONTRACT §6.1; it replaces `TosConsentModal`). One dialog in all seven apps, every word from
 * the module: the title, the legal sentence with both documents linked inline (O11), the checkbox, "Cancel" and
 * "Enable Cloud Storage" (disabled until the box is ticked). A ×, Escape and Cancel all cancel, and cancelling shows
 * nothing. Accepting is the caller's: it stores the version, then opens the popup (`useSignInWithTosGate`).
 */
export function TermsDialog({ onAccept, onCancel }: { onAccept: () => void; onCancel: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const titleId = useId();
  const checkboxId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => { titleRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-msb="terms"
    >
      <div className="relative mx-4 w-full max-w-md rounded-lg bg-white p-6 shadow-lg dark:bg-zinc-900">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close"
          className="absolute right-3 top-3 rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <CloseIcon />
        </button>
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className="pr-8 text-lg font-semibold outline-none">
          {TERMS_TITLE}
        </h2>
        <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
          <Segments value={termsSentence(APP_WORDS)} />
        </p>
        <div className="mt-4 flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <input
            id={checkboxId}
            name="tosConsent"
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-zinc-300 accent-blue-600"
          />
          <label htmlFor={checkboxId}>{TERMS_CHECKBOX}</label>
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            {TERMS_CANCEL}
          </button>
          <button
            type="button"
            onClick={onAccept}
            disabled={!agreed}
            className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {TERMS_ACCEPT}
          </button>
        </div>
      </div>
    </div>
  );
}
