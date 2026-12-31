// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ProjectCard } from '../ProjectCard';
import type { Project } from '@/types/domain';
import { POOL, SETTINGS, baseline, extended, halfWay, projectOf } from '@/test/charterFixture';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: unknown; children: ReactNode }) => (
    <a href={typeof href === 'string' ? href : '#'} {...rest}>{children}</a>
  ),
}));

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p1',
    name: 'Apollo',
    // Project-level dates are intentionally DIFFERENT from the reforecast window,
    // so the test proves the card reads the reforecast, not these frozen values.
    startDate: '2026-01-15',
    endDate: '2026-08-31',
    activeReforecastId: 'rf1',
    reforecasts: [
      {
        id: 'rf1',
        name: 'Baseline',
        createdAt: '2026-06-01T00:00:00Z',
        startDate: '2026-06-01',
        endDate: '2026-12-31',
        reforecastDate: '2026-06-01',
        assignments: [],
        allocations: [],
        productivityWindows: [],
        actualCost: 0,
        baselineBudget: 100000,
      },
    ],
    ...overrides,
  };
}

const noopProps = {
  settings: null,
  pool: [],
  onDelete: vi.fn(),
};

describe('ProjectCard — date sourcing (Bug #1)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the most-recent reforecast window, not the frozen project-level dates', () => {
    const { container } = render(<ProjectCard project={makeProject()} {...noopProps} />);
    const text = container.textContent ?? '';
    expect(text).toContain('Jun 2026'); // reforecast.startDate
    expect(text).toContain('Dec 2026'); // reforecast.endDate
    expect(text).not.toContain('Jan 2026'); // project.startDate (stale)
    expect(text).not.toContain('Aug 2026'); // project.endDate (stale)
  });

  it('falls back to project dates when there are no reforecasts', () => {
    const p = makeProject({ reforecasts: [], activeReforecastId: null });
    const { container } = render(<ProjectCard project={p} {...noopProps} />);
    const text = container.textContent ?? '';
    expect(text).toContain('Jan 2026');
    expect(text).toContain('Aug 2026');
  });
});

describe('ProjectCard — a clamped window is marked (v0.44.6)', () => {
  const settings = {
    discountRateAnnual: 0.03, laborRates: [{ role: 'Dev', hourlyRate: 100 }], holidays: [],
    trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
  };
  function staffed(endDate: string): Project {
    const p = makeProject();
    p.reforecasts[0] = {
      ...p.reforecasts[0], endDate,
      assignments: [{ id: 'a1', poolMemberId: 'pm1' }],
      allocations: [{ memberId: 'a1', month: '2026-06', allocation: 1 }],
    };
    return p;
  }

  it('shows the marker beside the EAC when the figures cover only the first 100 years', () => {
    render(<ProjectCard {...noopProps} settings={settings} project={staffed('2300-12-31')} />);
    expect(screen.getByText('EAC:')).toBeInTheDocument();
    expect(screen.getByText('First 100 years only')).toBeInTheDocument();
  });

  it('shows no marker for a window the app calculates in full', () => {
    render(<ProjectCard {...noopProps} settings={settings} project={staffed('2026-12-31')} />);
    expect(screen.getByText('EAC:')).toBeInTheDocument();
    expect(screen.queryByText('First 100 years only')).not.toBeInTheDocument();
  });
});

describe('ProjectCard — reforecast stamp', () => {
  it('renders an "as of" stamp from the most-recent reforecast date', () => {
    render(<ProjectCard project={makeProject()} {...noopProps} />);
    expect(screen.getByText(/as of Jun 1, 2026/)).toBeDefined();
  });
});

describe('ProjectCard — actions', () => {
  beforeEach(() => vi.clearAllMocks());

  it('fires onExport and onClone', () => {
    const onExport = vi.fn();
    const onClone = vi.fn();
    render(
      <ProjectCard
        project={makeProject()}
        {...noopProps}
        onExport={onExport}
        onClone={onClone}
      />,
    );
    fireEvent.click(screen.getByLabelText('Export project as JSON'));
    expect(onExport).toHaveBeenCalledWith('p1');
    fireEvent.click(screen.getByLabelText('Clone project'));
    expect(onClone).toHaveBeenCalledWith('p1');
  });

  it('opens the color popover and fires onColorChange with a palette key', () => {
    const onColorChange = vi.fn();
    render(
      <ProjectCard project={makeProject()} {...noopProps} onColorChange={onColorChange} />,
    );
    fireEvent.click(screen.getByLabelText('Set tile color'));
    fireEvent.click(screen.getByLabelText('Teal'));
    expect(onColorChange).toHaveBeenCalledWith('p1', 'teal');
  });

  it('fires onColorChange(undefined) when clearing the color', () => {
    const onColorChange = vi.fn();
    render(
      <ProjectCard
        project={makeProject({ color: 'teal' })}
        {...noopProps}
        onColorChange={onColorChange}
      />,
    );
    fireEvent.click(screen.getByLabelText('Set tile color'));
    fireEvent.click(screen.getByLabelText('No color'));
    expect(onColorChange).toHaveBeenCalledWith('p1', undefined);
  });
});

describe('ProjectCard — archiving', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders the Archived badge only when archived, after the Shared badge when both present', () => {
    const { rerender, container } = render(
      <ProjectCard project={makeProject()} {...noopProps} />,
    );
    expect(screen.queryByText('Archived')).toBeNull();

    rerender(
      <ProjectCard project={makeProject({ archived: true })} {...noopProps} isShared />,
    );
    const h3 = container.querySelector('h3');
    const txt = h3?.textContent ?? '';
    expect(txt).toContain('Shared');
    expect(txt).toContain('Archived');
    expect(txt.indexOf('Archived')).toBeGreaterThan(txt.indexOf('Shared'));
  });

  it('shows a hover-revealed Archive button on an active card and calls onArchive', () => {
    const onArchive = vi.fn();
    const onUnarchive = vi.fn();
    render(
      <ProjectCard
        project={makeProject()}
        {...noopProps}
        onArchive={onArchive}
        onUnarchive={onUnarchive}
      />,
    );
    const archiveBtn = screen.getByLabelText('Archive project');
    // Active-card archive follows the hover-reveal rule (collapses when idle).
    expect(archiveBtn.className).toContain('group-hover:inline-flex');
    expect(screen.queryByLabelText('Unarchive project')).toBeNull();
    fireEvent.click(archiveBtn);
    expect(onArchive).toHaveBeenCalledWith('p1');
    expect(onUnarchive).not.toHaveBeenCalled();
  });

  it('shows an always-visible Unarchive button on an archived card and calls onUnarchive', () => {
    const onArchive = vi.fn();
    const onUnarchive = vi.fn();
    render(
      <ProjectCard
        project={makeProject({ archived: true })}
        {...noopProps}
        onArchive={onArchive}
        onUnarchive={onUnarchive}
      />,
    );
    const unarchiveBtn = screen.getByLabelText('Unarchive project');
    // Unarchive is always visible — NOT hover-revealed (the only way back on touch).
    expect(unarchiveBtn.className).not.toContain('group-hover:inline-flex');
    expect(screen.queryByLabelText('Archive project')).toBeNull();
    fireEvent.click(unarchiveBtn);
    expect(onUnarchive).toHaveBeenCalledWith('p1');
    expect(onArchive).not.toHaveBeenCalled();
  });

  // An archived card is faded on its CONTENT, never as a whole: opacity on an
  // ancestor also fades the action buttons, which took their resting grey from
  // 3.95:1 to 2.10:1 (light) when the whole card carried opacity-60.
  const tokens = (el: Element) => el.className.split(/\s+/);

  it('fades an archived card’s link, and neither its grip nor any ancestor of its buttons (v0.46.0)', () => {
    const { container } = render(
      <ProjectCard
        project={makeProject({ archived: true })}
        {...noopProps}
        onUnarchive={vi.fn()}
      />,
    );
    const card = container.firstElementChild as HTMLElement;
    expect(tokens(card), 'card').not.toContain('opacity-60');

    const link = container.querySelector('a[href="/projects/p1"]') as Element;
    expect(tokens(link), 'link faded').toContain('opacity-60');
    expect(tokens(link), 'link lifts on tile hover').toContain('group-hover:opacity-100');
    // The grip still drags, so it is an active control held to 3:1 archived or not (FRAME26 clean-up M2): no fade on
    // it or on anything between it and the card.
    for (let el: Element | null = container.querySelector('[title="Drag to reorder"]'); el && el !== card; el = el.parentElement) {
      expect(tokens(el), `grip: <${el.tagName.toLowerCase()}>`).not.toContain('opacity-60');
    }

    for (const label of ['Unarchive project', 'Delete project', 'Set tile color']) {
      for (let el: Element | null = screen.getByLabelText(label); el && el !== card.parentElement; el = el.parentElement) {
        expect(tokens(el), `${label}: ancestor <${el.tagName.toLowerCase()}>`).not.toContain('opacity-60');
      }
    }
  });

  it('fades nothing on an active card', () => {
    const { container } = render(<ProjectCard project={makeProject()} {...noopProps} />);
    expect(container.querySelectorAll('.opacity-60')).toHaveLength(0);
  });

  it('fades an archived card being dragged once, at opacity-40, not also at 60', () => {
    const { container } = render(
      <ProjectCard project={makeProject({ archived: true })} {...noopProps} isDragging />,
    );
    expect(tokens(container.firstElementChild as Element)).toContain('opacity-40');
    expect(container.querySelectorAll('.opacity-60')).toHaveLength(0);
  });
});

// The tile action buttons' resting grey: the SPERT Suite's tile-icon grey, measured
// at 3.60:1 or better (light) and 6.45:1 or better (dark) on every tile tint, where
// the old zinc-300 / dark zinc-600 measured 1.35-2.56:1 (WCAG 1.4.11 asks for 3:1).
// jsdom applies no Tailwind, so these pin the CLASS TOKENS; the colours themselves
// were measured in a browser. Tokens are compared whole, because a substring check
// for "text-zinc-300" would also match the legitimate "dark:hover:text-zinc-300".
describe('ProjectCard — resting icon colour (WCAG 1.4.11)', () => {
  const tokens = (el: Element) => el.className.split(/\s+/);
  const allActions = {
    onExport: vi.fn(),
    onClone: vi.fn(),
    onArchive: vi.fn(),
    onUnarchive: vi.fn(),
    onColorChange: vi.fn(),
  };

  it('every action button on an active tile rests in #808080, dark #9ca3af', () => {
    render(<ProjectCard project={makeProject()} {...noopProps} {...allActions} />);
    for (const label of [
      'Export project as JSON',
      'Clone project',
      'Archive project',
      'Set tile color',
      'Delete project',
    ]) {
      const t = tokens(screen.getByLabelText(label));
      expect(t, `${label}: light rest`).toContain('text-[#808080]');
      expect(t, `${label}: dark rest`).toContain('dark:text-[#9ca3af]');
      expect(t, `${label}: old light grey`).not.toContain('text-zinc-300');
      expect(t, `${label}: old dark grey`).not.toContain('dark:text-zinc-600');
    }
  });

  // FRAME26 clean-up M2 (v0.46.0): the grip rests in the same grey, on an active tile and on an archived one, where it
  // is no longer faded. It was zinc-300 / dark zinc-600, 1.47 / 2.29:1 on the page.
  it.each([false, true])('the drag grip rests in the same grey (archived: %s)', (archived) => {
    const { container } = render(<ProjectCard project={makeProject({ archived })} {...noopProps} {...allActions} />);
    const t = tokens(container.querySelector('[title="Drag to reorder"]')!);
    expect(t).toContain('text-[#808080]');
    expect(t).toContain('dark:text-[#9ca3af]');
    expect(t).not.toContain('text-zinc-300');
    expect(t).not.toContain('dark:text-zinc-600');
  });

  it('the always-visible Unarchive button rests in the same grey', () => {
    render(
      <ProjectCard project={makeProject({ archived: true })} {...noopProps} {...allActions} />,
    );
    const t = tokens(screen.getByLabelText('Unarchive project'));
    expect(t).toContain('text-[#808080]');
    expect(t).toContain('dark:text-[#9ca3af]');
    expect(t).not.toContain('text-zinc-300');
  });

  it('the no-colour swatch ring is drawn in the button colour; a set colour keeps its own ring', () => {
    const { rerender } = render(
      <ProjectCard project={makeProject()} {...noopProps} {...allActions} />,
    );
    const ring = () => screen.getByLabelText('Set tile color').querySelector('span') as Element;
    expect(tokens(ring()), 'no colour').toContain('border-current');
    expect(tokens(ring()), 'no colour: old grey').not.toContain('border-zinc-400');

    rerender(<ProjectCard project={makeProject({ color: 'teal' })} {...noopProps} {...allActions} />);
    expect(tokens(ring()), 'teal').toContain('border-black/10');
    expect(tokens(ring()), 'teal').not.toContain('border-current');
  });

  it('hovering Archive darkens it (amber-700), never fades it (amber-500 is 1.95:1)', () => {
    render(<ProjectCard project={makeProject()} {...noopProps} {...allActions} />);
    const t = tokens(screen.getByLabelText('Archive project'));
    expect(t).toContain('hover:text-amber-700');
    expect(t).not.toContain('hover:text-amber-500');
  });
});

describe('ProjectCard — Leave in Delete’s place (A-01 tile Leave, v0.47.7)', () => {
  beforeEach(() => vi.clearAllMocks());
  const tokens = (el: Element) => el.className.split(/\s+/);
  const actions = {
    onExport: vi.fn(),
    onClone: vi.fn(),
    onArchive: vi.fn(),
    onUnarchive: vi.fn(),
    onColorChange: vi.fn(),
  };

  it('[FAILS-TODAY] given onLeave, the tile shows Leave and NO Delete', () => {
    render(<ProjectCard project={makeProject()} {...noopProps} {...actions} onLeave={vi.fn()} />);
    const leave = screen.queryByRole('button', { name: 'Leave project' });
    expect(leave, 'a member tile offers Leave').not.toBeNull();
    expect(leave!.getAttribute('title')).toBe('Leave project');
    expect(screen.queryByRole('button', { name: 'Delete project' }), 'and never Delete beside it').toBeNull();
  });

  it('[REGRESSION] without onLeave (an owner, or local mode) the tile shows Delete and NO Leave', () => {
    render(<ProjectCard project={makeProject()} {...noopProps} {...actions} />);
    expect(screen.queryByRole('button', { name: 'Delete project' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Leave project' })).toBeNull();
  });

  it('[FAILS-TODAY] Leave sits in Delete’s slot: last in the cluster, after the swatch, always visible, and calls onLeave not onDelete', () => {
    const onLeave = vi.fn();
    const onDelete = vi.fn();
    render(
      <ProjectCard project={makeProject()} settings={null} pool={[]} onDelete={onDelete} {...actions} onLeave={onLeave} />,
    );
    const leave = screen.getByRole('button', { name: 'Leave project' });
    const cluster = screen.getByLabelText('Set tile color').parentElement!;
    expect(leave.parentElement, 'in the same cluster as the swatch').toBe(cluster);
    expect(cluster.lastElementChild, 'the last control, where Delete is for an owner').toBe(leave);
    expect(leave.previousElementSibling, 'right after the swatch').toBe(screen.getByLabelText('Set tile color'));
    expect(tokens(leave), 'always visible, not hover-revealed').not.toContain('hidden');
    expect(leave.getAttribute('data-tile-leave'), 'findable by project id, for focus return').toBe('p1');
    fireEvent.click(leave);
    expect(onLeave).toHaveBeenCalledWith('p1');
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('[FAILS-TODAY] an archived member tile also has Leave in Delete’s slot', () => {
    render(<ProjectCard project={makeProject({ archived: true })} {...noopProps} {...actions} onLeave={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Leave project' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete project' })).toBeNull();
  });

  it('[FAILS-TODAY] the glyph is the suite’s door-and-arrow, drawn exactly', () => {
    render(<ProjectCard project={makeProject()} {...noopProps} {...actions} onLeave={vi.fn()} />);
    const svg = screen.getByRole('button', { name: 'Leave project' }).querySelector('svg')!;
    expect(svg, 'an svg glyph').not.toBeNull();
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('fill')).toBe('none');
    expect(svg.getAttribute('stroke')).toBe('currentColor');
    expect(svg.getAttribute('stroke-width')).toBe('2.25');
    expect(svg.getAttribute('stroke-linecap')).toBe('round');
    expect(svg.getAttribute('stroke-linejoin')).toBe('round');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect((svg.getAttribute('class') ?? '').split(/\s+/), 'sized as Delete’s glyph').toEqual(expect.arrayContaining(['h-4', 'w-4']));
    expect(Array.from(svg.children).map((c) => c.tagName.toLowerCase())).toEqual(['path', 'polyline', 'line']);
    expect(svg.querySelector('path')!.getAttribute('d')).toBe('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4');
    expect(svg.querySelector('polyline')!.getAttribute('points')).toBe('16 17 21 12 16 7');
    const line = svg.querySelector('line')!;
    expect([line.getAttribute('x1'), line.getAttribute('y1'), line.getAttribute('x2'), line.getAttribute('y2')])
      .toEqual(['21', '12', '9', '12']);
  });

  it('[FAILS-TODAY] Leave and Delete rest grey and turn red on hover AND on keyboard focus, alike', () => {
    const { rerender } = render(<ProjectCard project={makeProject()} {...noopProps} {...actions} onLeave={vi.fn()} />);
    const red = ['text-[#808080]', 'hover:text-red-500', 'focus-visible:text-red-500', 'dark:focus-visible:text-red-400'];
    expect(tokens(screen.getByRole('button', { name: 'Leave project' }))).toEqual(expect.arrayContaining(red));
    rerender(<ProjectCard project={makeProject()} {...noopProps} {...actions} />);
    expect(tokens(screen.getByRole('button', { name: 'Delete project' }))).toEqual(expect.arrayContaining(red));
  });

  it('[FAILS-TODAY] the name keeps 128px clear of the corner icons and breaks an unbroken word', () => {
    // Measured: hovered, the cluster is 126px wide and starts 8px inside the
    // border, so it reaches 134px in; the name's text stops at 20px (p-5) plus
    // its right padding. pr-24 (96px) stopped at 116px, under the icons.
    // pr-32 stops at 148px. A 60-character word would overflow any padding
    // without break-words.
    render(<ProjectCard project={makeProject()} {...noopProps} {...actions} />);
    const h3 = screen.getByRole('heading', { level: 3 });
    expect(tokens(h3)).toEqual(expect.arrayContaining(['pr-32', 'break-words']));
    expect(tokens(h3)).not.toContain('pr-24');
  });
});

describe('ProjectCard — a kept copy is marked (contract §7.4, v0.50.0)', () => {
  it('kept: the tile carries the module\'s marker inside its link; not kept: none', () => {
    const { unmount } = render(<ProjectCard project={makeProject()} {...noopProps} kept />);
    const marker = screen.getByText("Copy · changes here don't reach your account");
    expect(marker.getAttribute('data-msb')).toBe('kept-copy');
    expect(marker.closest('a')?.getAttribute('href')).toBe('/projects/p1');
    unmount();
    render(<ProjectCard project={makeProject()} {...noopProps} />);
    expect(screen.getByRole('heading', { level: 3 }).textContent, 'the same tile rendered').toContain('Apollo');
    expect(screen.queryByText(/changes here don't reach your account/)).toBeNull();
  });
});

describe('ProjectCard: Charter Budget stays in its panel (v0.51.0)', () => {
  it('B10: the tile shows the budget, and neither how likely it is to be enough nor the charter label', () => {
    const { container } = render(
      <ProjectCard project={projectOf([baseline(), halfWay(), extended()])} {...noopProps} settings={SETTINGS} pool={POOL} />,
    );
    expect(container.textContent, 'priced: $50,000 spent and 173 days of work left').toContain('$129,358');
    expect(container.textContent).toContain('$121,041');
    expect(container.textContent).not.toMatch(/likely|34%|Set at|P80/);
  });
});
