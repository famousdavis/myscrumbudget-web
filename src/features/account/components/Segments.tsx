// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { Fragment } from 'react';
import { LEGAL_URLS, type Segments as SegmentList } from '@/lib/spert-account';

/**
 * Renders the account module's segments (ACCOUNT-CONTRACT §13): a `{ mark }` is the frame's inline mark
 * (`.sf-mark.sf-mark--inline`, stylesheet v5, D17), never the brand title's bare `.sf-mark`; a `{ link }` opens the legal
 * document in a new tab.
 */
export function Segments({ value, markClass = 'sf-mark sf-mark--inline' }: {
  value: SegmentList;
  /** The About page keeps its own marks' class (`.sf-mark--tm`, FRAME26 About), so its words read as one page. */
  markClass?: string;
}) {
  return (
    <>
      {value.map((seg, i) => {
        if (typeof seg === 'string') return <Fragment key={i}>{seg}</Fragment>;
        if ('mark' in seg) return <span key={i} className={markClass}>{seg.mark}</span>;
        return (
          <a key={i} href={LEGAL_URLS[seg.link]} target="_blank" rel="noopener noreferrer" className="underline">
            {seg.text}
          </a>
        );
      })}
    </>
  );
}
