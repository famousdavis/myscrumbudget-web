// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Tab-close flush (v0.50.0, the SPEC's §5.3 close flush; William: "Fold into v0.50.0").
 *
 * At `pagehide` and `beforeunload`: blur the focused element, so a draft that commits on blur reaches its hook, then
 * send every queue's waiting value to **the repository in use**, the one each hook was created with. It is never
 * decided by a stored mode: until v0.49.3 a stored mode of `cloud` with no live session cancelled every save, while the
 * page was writing this browser's store, and the last edit in the 500 ms debounce was dropped at a close.
 *
 * Signed in, a waiting value goes beside a save in flight (G20's exception): the page is closing, so it cannot wait.
 * A send at a close is best effort (R-MSB-3): MSB uses `memoryLocalCache()`, and a network write may not complete
 * before unload.
 */
import { closeFlushAll } from '@/lib/storage/pendingSaveRegistry';

function handleTabClose(): void {
  try {
    const el = typeof document !== 'undefined' ? document.activeElement : null;
    if (el instanceof HTMLElement) el.blur();
  } catch {
    /* a blur that throws must not stop the flush */
  }
  closeFlushAll();
}

export function registerTabCloseFlush(): () => void {
  if (typeof window === 'undefined') return () => {};
  const handlePageHide = () => handleTabClose();
  const handleBeforeUnload = () => handleTabClose();
  window.addEventListener('pagehide', handlePageHide);
  window.addEventListener('beforeunload', handleBeforeUnload);
  return () => {
    window.removeEventListener('pagehide', handlePageHide);
    window.removeEventListener('beforeunload', handleBeforeUnload);
  };
}
