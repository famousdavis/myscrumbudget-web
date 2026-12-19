// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/** The Terms dialog (ACCOUNT-CONTRACT §6.1, v0.50.0): the module's words, both links inline, and three ways to cancel. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TermsDialog } from '../components/TermsDialog';
import { LEGAL_URLS, TERMS_ACCEPT, TERMS_CANCEL, TERMS_CHECKBOX, TERMS_TITLE, plainText, termsSentence } from '@/lib/spert-account';
import { APP_WORDS } from '@/features/account/lib/words';

function renderDialog() {
  const onAccept = vi.fn();
  const onCancel = vi.fn();
  render(<TermsDialog onAccept={onAccept} onCancel={onCancel} />);
  return { onAccept, onCancel };
}

describe('TermsDialog', () => {
  it('a modal dialog named by the module\'s title, its sentence with both documents linked in a new tab', () => {
    renderDialog();
    const dialog = screen.getByRole('dialog', { name: TERMS_TITLE });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.textContent).toContain(plainText(termsSentence(APP_WORDS)));
    for (const [name, href] of [['Terms of Service', LEGAL_URLS.tos], ['Privacy Policy', LEGAL_URLS.privacy]] as const) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('target', '_blank');
    }
  });

  it('the accept button stays disabled until the box is ticked, then accepts', () => {
    const { onAccept } = renderDialog();
    const accept = screen.getByRole('button', { name: TERMS_ACCEPT });
    expect(accept).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: TERMS_CHECKBOX }));
    expect(accept).toBeEnabled();
    fireEvent.click(accept);
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it.each(['Cancel', '×', 'Escape'] as const)('%s cancels', (how) => {
    const { onAccept, onCancel } = renderDialog();
    if (how === 'Cancel') fireEvent.click(screen.getByRole('button', { name: TERMS_CANCEL }));
    else if (how === '×') fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    else fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onAccept).not.toHaveBeenCalled();
  });
});
