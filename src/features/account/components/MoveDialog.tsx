// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { Repository } from '@/lib/storage/repository';
import {
  CLOSE, KEEP_A_COPY, KEEP_A_COPY_NOTE, MAY_ALREADY_BE_IN_ACCOUNT, MOVING, NOT_NOW, SELECT_ALL, couldNotMoveText,
  createdOn, firstVisitText, fromSharedItem, moveButton, movedText, settingChangedText, unsentChangesTo, uploadText,
  uploadTitle,
} from '@/lib/spert-account';
import { formatDateMedium } from '@/lib/utils/format';
import { APP_WORDS, MEANING_SETTING, keepRefusedText } from '@/features/account/lib/words';
import type { Candidate } from '@/features/account/lib/candidates';
import { closeMove, keepMove, loadCandidates, runMove, type MoveItem, type MoveResult } from '@/features/account/lib/move';
import { Segments } from './Segments';
import { CloseIcon } from './CloseIcon';

export type MoveOpenReason = 'interactive' | 'd10' | 'review';

type Phase =
  | { kind: 'loading' }
  | { kind: 'choose'; list: Candidate[] }
  | { kind: 'moving'; list: Candidate[] }
  | { kind: 'result'; result: MoveResult; closing: boolean; refused: number };

const toItem = (c: Candidate): MoveItem => (c.kind === 'hold'
  ? { kind: 'hold', heldId: c.key.slice('hold:'.length), name: c.name }
  : { kind: 'browser', browserId: c.key, name: c.name });

/**
 * The move's dialog (the SPEC's §7.3, §7.6, §7.7; ACCOUNT-CONTRACT §7.3, §7.4).
 *
 * - Every candidate is listed, nothing ticked at first. A held row reads "Unsent changes to ‹name›", and adds "From a
 *   project shared with you" only when someone else owns it (`shared`, AMEND2). The held-only text is used only when
 *   every row is the person's own hold (MSB can show ownership only of a hold).
 * - "Move ‹N› ‹projects›" is disabled at 0. While the move runs it reads "Moving…" and the dialog cannot be closed: no ×,
 *   no Escape, no backdrop, "Not now" disabled.
 * - The result screen: what moved, "Keep a copy in this browser" with its note, §7.7's meaning line, what could not move
 *   with each reason, and Close. Close without Keep removes the moved copies on a fingerprint match (`closeMove`); with
 *   Keep, each record becomes `kept` (`keepMove`), and if storage refuses, B.1's line shows before Close ends it.
 */
export function MoveDialog({ uid, email, repository, reason, onClose }: {
  uid: string;
  email: string;
  repository: Repository;
  reason: MoveOpenReason;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [keep, setKeep] = useState(false);
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const busy = phase.kind === 'moving' || (phase.kind === 'result' && phase.closing);

  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    let live = true;
    loadCandidates(uid, repository).then(
      (c) => { if (live) setPhase({ kind: 'choose', list: c.list }); },
      () => { if (live) closeRef.current(); }, // the account could not be read: nothing to offer
    );
    return () => { live = false; };
  }, [uid, repository]);

  useEffect(() => { titleRef.current?.focus(); }, [phase.kind]);

  // While the dialog is open, no key reaches the page's own shortcuts (Ctrl+Z, Ctrl+Shift+Z, the grid's keys): they
  // listen on `document`, and this listens on `window` in the capture phase, which comes first. The person cannot see
  // the page behind the dialog, so an undo there would change a project unseen. v0.49.3's PageShortcutsOff did the same
  // under the upload (RULING-ITEM3 observation 1). Tab, Enter and Space keep working: they are the browser's. Escape
  // keeps the dialog's own rule: it closes the list, never a run or the result screen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape' && !busy && phase.kind !== 'result') onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose, busy, phase.kind]);

  const list = phase.kind === 'choose' || phase.kind === 'moving' ? phase.list : [];
  const allOwnHeld = list.length > 0 && list.every((c) => c.held && !c.shared);

  const toggle = (key: string) => setTicked((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const allTicked = list.length > 0 && list.every((c) => ticked.has(c.key));

  const startMove = async () => {
    if (phase.kind !== 'choose' || ticked.size === 0) return;
    const items = phase.list.filter((c) => ticked.has(c.key)).map(toItem);
    setPhase({ kind: 'moving', list: phase.list });
    try {
      const result = await runMove(items, { uid, repository });
      setPhase({ kind: 'result', result, closing: false, refused: 0 });
    } catch {
      onClose(); // the session ended mid-run: its records stay `pending`, for the settle (B23)
    }
  };

  const finish = async () => {
    if (phase.kind !== 'result' || phase.closing) return;
    if (phase.refused > 0) { onClose(); return; }
    const moved = phase.result.moved;
    if (keep) {
      const refused = keepMove(moved, { uid });
      if (refused > 0) { setPhase({ ...phase, refused }); return; }
      onClose();
      return;
    }
    setPhase({ ...phase, closing: true });
    try { await closeMove(moved, { uid, repository }); } catch { /* the copies and records stay, for the settle */ }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 font-sans"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy && phase.kind !== 'result') onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-msb="move"
        className="relative mx-4 w-full max-w-lg rounded-lg bg-white p-6 shadow-lg dark:bg-zinc-900"
      >
        {phase.kind !== 'result' && (
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="absolute right-3 top-3 rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <CloseIcon />
          </button>
        )}
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className="pr-8 text-lg font-semibold outline-none">
          {uploadTitle(APP_WORDS)}
        </h2>

        {(phase.kind === 'choose' || phase.kind === 'moving') && (
          <>
            {reason === 'd10' && (
              <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400"><Segments value={firstVisitText(APP_WORDS)} /></p>
            )}
            <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">{uploadText(email, APP_WORDS, allOwnHeld)}</p>
            <label className="mt-4 flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={allTicked}
                disabled={busy}
                onChange={() => setTicked(allTicked ? new Set() : new Set(list.map((c) => c.key)))}
              />
              {SELECT_ALL}
            </label>
            <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto" data-msb="move-rows">
              {list.map((c) => (
                <MoveRow key={c.key} candidate={c} ticked={ticked.has(c.key)} disabled={busy} onToggle={() => toggle(c.key)} />
              ))}
            </ul>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="rounded border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                {NOT_NOW}
              </button>
              <button
                type="button"
                onClick={() => { void startMove(); }}
                disabled={busy || ticked.size === 0}
                className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {phase.kind === 'moving' ? MOVING : moveButton(ticked.size, APP_WORDS)}
              </button>
            </div>
          </>
        )}

        {phase.kind === 'result' && (
          <div data-msb="move-result">
            {phase.result.moved.length > 0 && (
              <>
                <p className="mt-3 text-sm">{movedText(phase.result.moved.length, email, APP_WORDS)}</p>
                {phase.result.settingChanged > 0 && (
                  <p className="mt-2 text-sm">{settingChangedText(phase.result.settingChanged, MEANING_SETTING, APP_WORDS)}</p>
                )}
                <label className="mt-3 flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={keep}
                    disabled={busy || phase.refused > 0}
                    onChange={() => setKeep((k) => !k)}
                  />
                  <span>
                    <span className="block font-medium">{KEEP_A_COPY}</span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400">{KEEP_A_COPY_NOTE}</span>
                  </span>
                </label>
              </>
            )}
            {phase.result.failed.length > 0 && (
              <>
                <p className="mt-3 text-sm">{couldNotMoveText(phase.result.failed.length, APP_WORDS)}</p>
                <ul className="mt-1 list-disc pl-5 text-sm">
                  {phase.result.failed.map((f) => (
                    <li key={f.key}>{f.name}: {f.reason}</li>
                  ))}
                </ul>
              </>
            )}
            {phase.refused > 0 && <p role="alert" className="mt-3 text-sm">{keepRefusedText(phase.refused)}</p>}
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => { void finish(); }}
                disabled={phase.closing}
                className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {CLOSE}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * One row of the list. A held row reads "Unsent changes to ‹name›" and adds "From a project shared with you" only when
 * someone else owns the project (`shared`; AMEND2: an owner's own project held with `shared: false` has no such line).
 */
export function MoveRow({ candidate: c, ticked, disabled, onToggle }: {
  candidate: Candidate; ticked: boolean; disabled: boolean; onToggle: () => void;
}) {
  return (
    <li data-msb="move-row">
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={ticked} disabled={disabled} onChange={onToggle} />
        <span className="min-w-0">
          <span className="block font-medium">{c.held ? unsentChangesTo(c.name) : c.name}</span>
          {c.createdOn && (
            <span className="block text-xs text-zinc-500 dark:text-zinc-400">{createdOn(formatDateMedium(c.createdOn))}</span>
          )}
          {c.mayAlready && <span className="block text-xs text-zinc-500 dark:text-zinc-400">{MAY_ALREADY_BE_IN_ACCOUNT}</span>}
          {c.held && c.shared && (
            <span className="block text-xs text-zinc-500 dark:text-zinc-400">{fromSharedItem(APP_WORDS)}</span>
          )}
        </span>
      </label>
    </li>
  );
}
