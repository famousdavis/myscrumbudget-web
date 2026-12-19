// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The close flush (v0.50.0, the SPEC's §5.3; William's tab-close decision, "Fold into v0.50.0").
 *
 * §0's loss at 218482c: with Cloud stored and no live session, the page writes this browser's store, but a tab close
 * cancelled every save because the stored mode read `cloud`; the last edit in the 500 ms debounce was dropped. Measured
 * at 218482c: 0.07 kept in local mode, stays 0.03 with Cloud stored. The tests below run the real hook and the real
 * registry; the falsifier is 218482c's rule (decide by `msb:storageMode`), which loses the edit.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { render, fireEvent } from '@testing-library/react';
import { createElement, useState } from 'react';
import { registerTabCloseFlush } from '../tabCloseFlush';
import { cancelAll } from '../pendingSaveRegistry';
import { useDebouncedSave } from '@/hooks/useDebouncedSave';

const STORE = 'msb:projects';
let unregister: () => void = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  unregister = registerTabCloseFlush();
});
afterEach(() => {
  unregister();
  act(() => cancelAll());
  vi.useRealTimers();
});

/** A hook that writes this browser's store, as the localStorage repository does. */
function useBrowserSave() {
  return useDebouncedSave<number>((v) => { localStorage.setItem(STORE, JSON.stringify({ actualCost: v })); });
}
const stored = () => JSON.parse(localStorage.getItem(STORE) ?? 'null')?.actualCost ?? null;

describe('the close flush sends to the repository in use, whatever the stored mode', () => {
  for (const [state, setup] of [
    ['signed out, no mode', () => {}],
    ['Cloud stored with no live session (§0)', () => { localStorage.setItem('msb:storageMode', 'cloud'); }],
    ['restoring settled signed out with Cloud left stored', () => {
      localStorage.setItem('msb:storageMode', 'cloud');
      localStorage.setItem('msb:acct:hint', '1');
    }],
  ] as const) {
    it(`${state}: an edit in the debounce is in the store at pagehide`, () => {
      setup();
      localStorage.setItem(STORE, JSON.stringify({ actualCost: 0.03 }));
      const { result } = renderHook(() => useBrowserSave());
      act(() => result.current.save(0.07));
      expect(stored(), 'precondition: the edit is still in the debounce').toBe(0.03);
      window.dispatchEvent(new Event('pagehide'));
      expect(stored()).toBe(0.07);
    });
  }

  it('beforeunload flushes too', () => {
    const { result } = renderHook(() => useBrowserSave());
    act(() => result.current.save(0.11));
    window.dispatchEvent(new Event('beforeunload'));
    expect(stored()).toBe(0.11);
  });

  it('a waiting value goes beside a save in flight (G20\'s exception)', () => {
    const calls: number[] = [];
    const { result } = renderHook(() => useDebouncedSave<number>((v) => { calls.push(v); return new Promise<void>(() => {}); }));
    act(() => { result.current.save(1); vi.advanceTimersByTime(500); });
    act(() => result.current.save(2));
    window.dispatchEvent(new Event('pagehide'));
    expect(calls).toEqual([1, 2]);
  });

  it('[REGRESSION] a value already QUEUED behind the save in flight goes too (the blind PR reviews\' P-04, M74)', () => {
    const calls: number[] = [];
    const { result } = renderHook(() => useDebouncedSave<number>((v) => { calls.push(v); return new Promise<void>(() => {}); }));
    act(() => { result.current.save(1); vi.advanceTimersByTime(500); });
    act(() => { result.current.save(2); vi.advanceTimersByTime(500); });
    expect(calls, 'precondition: 2 left the debounce and waits behind 1 in flight').toEqual([1]);
    window.dispatchEvent(new Event('pagehide'));
    expect(calls).toEqual([1, 2]);
  });

  it('a focused draft that commits on blur is blurred first, then sent', () => {
    function Field() {
      const { save } = useBrowserSave();
      const [draft, setDraft] = useState('');
      return createElement('input', {
        'aria-label': 'Actual Cost',
        value: draft,
        onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
        onBlur: () => save(Number(draft)),
      });
    }
    const { getByLabelText } = render(createElement(Field));
    const input = getByLabelText('Actual Cost') as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: '0.09' } });
    expect(document.activeElement).toBe(input);
    window.dispatchEvent(new Event('pagehide'));
    expect(stored()).toBe(0.09);
  });

  it('cleanup removes both listeners', () => {
    const { result } = renderHook(() => useBrowserSave());
    unregister();
    act(() => result.current.save(0.5));
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('beforeunload'));
    expect(stored()).toBeNull();
  });
});
