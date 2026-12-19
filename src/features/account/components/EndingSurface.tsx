// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

/**
 * What an ending shows (the SPEC's §8; contract §8): the §8.1 question while it is open, the notices an ending leaves in
 * the notices slot (each with "Got it"), and the polite live region's line after a sign-out by choice.
 *
 * Both parts sit OUTSIDE `PageGate`: an ending closes the gate and remounts the page, and what the person is told must
 * live through that. `EndingNotices` is in the notices slot and renders nothing without a notice (the slot is hidden
 * when `:empty`); `EndingOverlay` (the question and the live region) is after `.sf-app`, as the toast container is. The live region has no
 * `role="status"` (that role names the gate's and the restore's "Loading…"). Every word comes from `spert-account.ts`
 * (approved). Item 2 restyles the surfaces; the words and the answers stay.
 */
import {
  GOT_IT, KEEP_AND_SIGN_OUT, SIGN_OUT_ANYWAY, STAY_SIGNED_IN, UNSENT_LOST_ADDENDUM, UNSENT_PROMPT,
} from '@/lib/spert-account';
import { BaseDialog, dialogButtonStyles } from '@/components/BaseDialog';
import { answerEndingQuestion, dismissEndingNotice, useEndingUi } from '../lib/endingSteps';

export function EndingNotices() {
  const { notices } = useEndingUi();
  return (
    <>
      {notices.map((n) => (
        <div key={n.id} className="sf-notice sf-notice--info" data-msb="ending-notice">
          <p>{n.lines.join(' ')}</p>
          <button type="button" className="sf-notice-dismiss" onClick={() => dismissEndingNotice(n.id)}>
            {GOT_IT}
          </button>
        </div>
      ))}
    </>
  );
}

export function EndingOverlay() {
  const { question, announcement } = useEndingUi();
  return (
    <>
      {/* J5: `top: 0` here, never in the vendored stylesheet. `.sf-sr` is `position: absolute` with no `top`, and this
          region sits after `.sf-app`, so its static place is 1 px below the footer: it made every page 1 px taller than
          the footer, which frame-check measured as `footer.position` -1 on every screen (FRAME §3). */}
      <div className="sf-sr" style={{ top: 0 }} aria-live="polite" data-msb="ending-announcement">{announcement}</div>
      {question && (
        <BaseDialog
          title={UNSENT_PROMPT}
          actions={(
            <>
              <button type="button" className={dialogButtonStyles.primary} autoFocus
                onClick={() => answerEndingQuestion('stay')}>{STAY_SIGNED_IN}</button>
              {question.holds.length > 0 && (
                <button type="button" className={dialogButtonStyles.cancel}
                  onClick={() => answerEndingQuestion('keep')}>{KEEP_AND_SIGN_OUT}</button>
              )}
              <button type="button" className={dialogButtonStyles.cancel}
                onClick={() => answerEndingQuestion('anyway')}>{SIGN_OUT_ANYWAY}</button>
            </>
          )}
        >
          {(question.unholdable || question.lost.length > 0) && (
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{UNSENT_LOST_ADDENDUM}</p>
          )}
        </BaseDialog>
      )}
    </>
  );
}
