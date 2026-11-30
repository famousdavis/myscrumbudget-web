// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

// The collapsible section's header tells a screen reader whether the section is open (v0.47.2). Before, the button had
// no aria-expanded, and its ▶ arrow was read as part of its name.

import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CollapsibleSection } from '../CollapsibleSection';

describe('CollapsibleSection', () => {
  it('starts closed: aria-expanded is false and the content is absent', () => {
    render(<CollapsibleSection title="Labor Rate Table"><p>Body</p></CollapsibleSection>);
    const button = screen.getByRole('button', { name: 'Labor Rate Table' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Body')).toBeNull();
  });

  it('opens and closes, with aria-expanded following', () => {
    const onOpen = vi.fn();
    render(<CollapsibleSection title="Holiday Calendar" onOpen={onOpen}><p>Body</p></CollapsibleSection>);
    const button = screen.getByRole('button', { name: 'Holiday Calendar' });
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Body')).toBeTruthy();
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Body')).toBeNull();
  });

  it('the name is the title (with any count), not the arrow: the arrow is aria-hidden', () => {
    render(<CollapsibleSection title="Sharing" count={3}><p>Body</p></CollapsibleSection>);
    const button = screen.getByRole('button', { name: 'Sharing 3' });
    const arrow = button.firstElementChild!;
    expect(arrow.textContent).toBe('▶');
    expect(arrow.getAttribute('aria-hidden')).toBe('true');
  });

  it('is type="button", so it can never submit a surrounding form', () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(<form onSubmit={onSubmit}><CollapsibleSection title="Inside a form"><p>Body</p></CollapsibleSection></form>);
    const button = screen.getByRole('button', { name: 'Inside a form' });
    expect(button.getAttribute('type')).toBe('button');
    fireEvent.click(button);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('when controlled, aria-expanded follows the open prop', () => {
    function Host() {
      const [open, setOpen] = useState(true);
      return <CollapsibleSection title="Controlled" open={open} onOpenChange={setOpen}><p>Body</p></CollapsibleSection>;
    }
    render(<Host />);
    const button = screen.getByRole('button', { name: 'Controlled' });
    expect(button.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });
});
