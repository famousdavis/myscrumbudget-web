// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useEffect, useRef, useState } from 'react';
import { getExportAttribution, setExportAttribution } from '@/lib/storage/fingerprint';
import { readAccountAttribution, writeAccountAttribution } from '@/lib/firebase/accountAttribution';
import { useSession } from '@/features/account/lib/sessionRuntime';
import { describeWriteError } from '@/lib/storage/localStorage';
import { useToast } from '@/components/Toast';
import { trackSave } from '@/lib/storage/pendingSaveRegistry';
import type { Attribution } from '@/features/account/lib/boot';

/**
 * Export Attribution follows the place (ACCOUNT-CONTRACT §11.2, the SPEC's §11; v0.50.0):
 *   - signed out, this browser's `msb:acct:attribution`, saved as it is typed (as before);
 *   - signed in, the account's `exportAttribution` field, read when the section opens and written BY MASK when a box
 *     loses the focus (no other settings field is touched). The boxes stay disabled until the account has answered (§6.1:
 *     not loaded is not empty), and stay so if it cannot. A sign-in or a sign-out blurs the focused box first (§4.6, §8),
 *     so a value being typed is saved where it was typed.
 * Never copied between the two by a sign-in or a move (A.4, D24 W-Q2). Settings sits inside `PageGate`, which starts the
 * section again when the session changes, so each place reads its own.
 */
export function ExportAttribution() {
  const session = useSession();
  const uid = session.status === 'signedIn' ? session.user?.uid ?? null : null;
  return uid ? <AccountAttribution uid={uid} /> : <BrowserAttribution />;
}

function BrowserAttribution() {
  const [value, setValue] = useState<Attribution>(() => getExportAttribution());
  const change = (next: Attribution) => { setValue(next); setExportAttribution(next); };
  return <AttributionFields value={value} onChange={change} />;
}

function AccountAttribution({ uid }: { uid: string }) {
  const { addToast } = useToast();
  const [value, setValue] = useState<Attribution | null>(null);
  const saved = useRef<Attribution | null>(null);

  useEffect(() => {
    let live = true;
    readAccountAttribution(uid).then(
      (a) => { if (!live) return; const v = a ?? { name: '', id: '' }; saved.current = v; setValue(v); },
      () => { /* unreadable: the boxes stay disabled (§6.1) */ },
    );
    return () => { live = false; };
  }, [uid]);

  const commit = () => {
    if (!value || (saved.current && saved.current.name === value.name && saved.current.id === value.id)) return;
    const next = value;
    // Tracked like every other account write (J1): an ending's bounded flush waits for it, and if it has not landed by
    // the bound it is named with the lost line (settings are unholdable, §9). Untracked, an offline sign-out dropped it
    // when the Firestore instance ended, and nothing said so.
    trackSave(writeAccountAttribution(uid, next)).then(
      () => { saved.current = next; },
      (err) => {
        const text = describeWriteError(err, 'Failed to save settings. Please check your connection.');
        if (text) addToast(text, 'error');
      },
    );
  };

  return <AttributionFields value={value ?? { name: '', id: '' }} disabled={value === null} onChange={setValue} onBlur={commit} />;
}

function AttributionFields({ value, disabled = false, onChange, onBlur }: {
  value: Attribution;
  disabled?: boolean;
  onChange: (next: Attribution) => void;
  onBlur?: () => void;
}) {
  return (
    <div>
      <h3 className="mb-3 text-sm font-medium text-zinc-700 dark:text-zinc-300">
        Export Attribution
      </h3>
      <p className="mb-4 text-xs text-zinc-500 dark:text-zinc-400">
        Identify yourself on exported files. These fields are included in JSON exports for traceability.
      </p>
      <div className="space-y-4">
        <div>
          <label
            htmlFor="exportAttrName"
            className="block text-sm font-medium text-zinc-700 dark:text-zinc-300"
          >
            Name
          </label>
          <input
            id="exportAttrName"
            name="exportAttrName"
            type="text"
            autoComplete="name"
            maxLength={100}
            value={value.name}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            onBlur={onBlur}
            placeholder="e.g., Jane Smith"
            className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
        <div>
          <label
            htmlFor="exportAttrId"
            className="block text-sm font-medium text-zinc-700 dark:text-zinc-300"
          >
            Identifier
          </label>
          <input
            id="exportAttrId"
            name="exportAttrId"
            type="text"
            autoComplete="off"
            maxLength={100}
            value={value.id}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, id: e.target.value })}
            onBlur={onBlur}
            placeholder="e.g., student ID, email, or team name"
            className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
      </div>
    </div>
  );
}
