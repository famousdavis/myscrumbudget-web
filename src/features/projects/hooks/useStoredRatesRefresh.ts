// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useEffect, useRef } from 'react';
import type { Project } from '@/types/domain';
import type { ProjectWithOwnership } from '@/lib/utils/costSnapshot';
import { useRepository } from '@/components/RepositoryProvider';

/**
 * When an owner opens a project that stores labor rates, bring those to the ones it uses (`refreshStoredRates`): once
 * for each opening of the page.
 *
 * ⚠️ NOT `trackSave`d, unlike every write of something a person did. Nobody asked for this one and nothing is lost if it
 * does not land: the owner's screen is already right, and the next opening tries again. Tracked, a slow one would hold
 * up a sign-out and be named there as an unsaved change. A failure is silent for the same reason.
 */
export function useStoredRatesRefresh(project: Project | null): void {
  const { repository } = useRepository();
  const askedFor = useRef<string | null>(null);
  const id = (project as ProjectWithOwnership | null)?._isOwner === true && project?._costSnapshot ? project.id : null;

  useEffect(() => {
    if (id === null || askedFor.current === id) return;
    askedFor.current = id;
    repository.refreshStoredRates(id).catch(() => {});
  }, [id, repository]);
}
