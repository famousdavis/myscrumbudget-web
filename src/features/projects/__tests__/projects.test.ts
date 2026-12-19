// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { describe, it, expect, beforeEach } from 'vitest';
import { createLocalStorageRepository } from '@/lib/storage/localStorage';
import type { Project } from '@/types/domain';
import { clearStoredKeys } from '@/test/clearStoredKeys';

const repo = createLocalStorageRepository();

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'test-project-1',
    name: 'Test Project',
    startDate: '2025-01-01',
    endDate: '2025-12-31',
    reforecasts: [
      {
        id: 'rf-baseline',
        name: 'Baseline',
        createdAt: '2025-01-01T00:00:00Z',
        startDate: '2025-01-01',
        endDate: '2025-12-31',
        reforecastDate: '2025-01-01',
        assignments: [],
        allocations: [],
        productivityWindows: [],
        actualCost: 100000,
        baselineBudget: 500000,
      },
    ],
    activeReforecastId: 'rf-baseline',
    ...overrides,
  };
}

describe('Project CRUD', () => {
  beforeEach(async () => {
    clearStoredKeys();
  });

  it('returns empty array when no projects exist', async () => {
    const projects = await repo.getProjects();
    expect(projects).toEqual([]);
  });

  it('creates and retrieves a project', async () => {
    const project = makeProject();
    await repo.saveProject(project);

    const retrieved = await repo.getProject('test-project-1');
    expect(retrieved).toEqual(project);
  });

  it('lists all projects', async () => {
    await repo.saveProject(makeProject({ id: 'p1', name: 'Project 1' }));
    await repo.saveProject(makeProject({ id: 'p2', name: 'Project 2' }));

    const projects = await repo.getProjects();
    expect(projects).toHaveLength(2);
    expect(projects.map((p) => p.name)).toEqual(['Project 1', 'Project 2']);
  });

  it('updates an existing project', async () => {
    const project = makeProject();
    await repo.saveProject(project);

    const updated = {
      ...project,
      name: 'Updated Name',
      reforecasts: project.reforecasts.map((rf) => ({
        ...rf,
        actualCost: 200000,
      })),
    };
    await repo.saveProject(updated);

    const retrieved = await repo.getProject('test-project-1');
    expect(retrieved?.name).toBe('Updated Name');
    expect(retrieved?.reforecasts[0].actualCost).toBe(200000);
  });

  it('deletes a project', async () => {
    await repo.saveProject(makeProject({ id: 'p1' }));
    await repo.saveProject(makeProject({ id: 'p2' }));

    await repo.deleteProject('p1');

    const projects = await repo.getProjects();
    expect(projects).toHaveLength(1);
    expect(projects[0].id).toBe('p2');
  });

  it('returns null for non-existent project', async () => {
    const project = await repo.getProject('does-not-exist');
    expect(project).toBeNull();
  });

  it('preserves project fields through save/load cycle', async () => {
    const project = makeProject({
      reforecasts: [
        {
          id: 'rf1',
          name: 'Reforecast 1',
          createdAt: '2025-06-01',
          startDate: '2025-07-01',
          endDate: '2025-12-31',
          reforecastDate: '2025-06-01',
          assignments: [{ id: 'a1', poolMemberId: 'pm1' }],
          allocations: [],
          productivityWindows: [],
          actualCost: 50000,
          baselineBudget: 500000,
        },
      ],
      activeReforecastId: 'rf1',
    });
    await repo.saveProject(project);

    const retrieved = await repo.getProject(project.id);
    expect(retrieved?.reforecasts[0].assignments).toHaveLength(1);
    expect(retrieved?.reforecasts[0].assignments[0].poolMemberId).toBe('pm1');
    expect(retrieved?.reforecasts).toHaveLength(1);
    expect(retrieved?.activeReforecastId).toBe('rf1');
    expect(retrieved?.reforecasts[0].actualCost).toBe(50000);
  });

  it('newly created project starts with empty assignments on baseline reforecast and no project-level assignments key', () => {
    const project = makeProject();
    expect(project.reforecasts[0].assignments).toEqual([]);
    expect((project as unknown as Record<string, unknown>).assignments).toBeUndefined();
  });
});
