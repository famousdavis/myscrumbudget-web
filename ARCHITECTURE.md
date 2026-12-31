# MyScrumBudget Web App - Architecture Document

## Part 1: Spreadsheet Analysis Summary

### Source File Overview
- **File**: MyScrumBudget_1.5.xlsx (GPL-licensed by William W. Davis)
- **Key Worksheets**: 
  - `MyScrumBudget™` — Main calculations (336 rows × 48 columns)
  - `Vlookups` — Labor rates and constants

### Computational Model

#### Inputs
| Input | Location | Type | Description |
|-------|----------|------|-------------|
| Start Date | E2 | Date | Project start date |
| Finish Date | E3 | Date | Project end date (informational) |
| Discount Rate | E4 | Decimal | Annual rate for NPV calculation (default 3%) |
| Actual Cost (AC) | K2 | Currency | Historical spend to date |
| Hours/Month | Vlookups!A16 | Integer | Working hours per month (160) |
| Rate Table | Vlookups!A4:B9 | Table | Role → Hourly Rate mapping |
| Team Members | Rows 8-107 | Table | Name, Role, Core/Ext per member |
| Allocations | D8:AN107 | Grid | % allocation per person per month |

#### Rate Table (Vlookups!A4:B9)
| Role | Hourly Rate |
|------|-------------|
| BA | $75 |
| IT-SoftEng | $100 |
| IT-Security | $90 |
| IT-DevOps | $80 |
| Manager | $150 |
| PMO | $120 |

#### Core Formulas

**1. Hourly Rate Lookup (Column AP)**
```
=IFNA(VLOOKUP(B8, Vlookups!$A$4:$B$9, 2, FALSE), "")
```
Maps each team member's role to their hourly rate.

**2. Monthly Cost per Person (Rows 113-212)**
```
=IFERROR($AP8 * Vlookups!$A$16 * D8, "")
```
`cost = hourly_rate × hours_per_month × allocation_percentage`

Example: Aaliyah (BA, $75/hr) at 25% allocation = 75 × 160 × 0.25 = $3,000/month

**3. Monthly Hours per Person (Rows 215-314)**
```
=IFERROR(D8 * Vlookups!$A$16, "")
```
`hours = allocation_percentage × hours_per_month`

**4. Monthly Cost Totals (Row 213)**
```
=SUM(D113:D212)
```
Sum of all person-costs for each month.

**5. Cumulative Cost (Row 214)**
```
=D213           (first month)
=E213 + D214    (subsequent months)
```
Running total of costs.

**6. Monthly Hours Totals (Row 315)**
```
=SUM(D215:D314)
```

**7. Cumulative Hours (Row 316)**
```
=D315           (first month)
=E315 + D316    (subsequent months)
```

**8. Month Activity Indicator (Row 317)**
```
=IF(SUM(D8:D107) > 0, 1, 0)
```
1 if any allocation exists in month, 0 otherwise.

#### Key Outputs

**Estimate to Complete (ETC) - K3**
```
=SUM(D113:AN212)
```
Total remaining forecasted cost across all months and team members.

**Estimate at Completion (EAC) - K4**
```
=K2 + K3
```
`EAC = Actual_Cost + ETC`

**Average Weekly Burn Rate - P2**
```
=K3 / ROUND(DATEDIF(E2, TEXT(EDATE(E2, MAX(SUM(D317:AN317),1)), "MM/DD/YYYY"), "d") / 7, 0)
```
`burn_rate = ETC / weeks_to_last_active_month`

**Note:** Burn rate uses the last month with allocations, not the project end date.

> **Web app divergence (v0.43.0, revised v0.44.0):** the app no longer follows this formula. `EDATE` counts every month carrying cost as a full month, so a project from Mon 2026-10-19 to Tue 2027-02-09 (16.4 weeks) read 22. v0.43.0 divided by calendar weeks (`weekdays / 5`, holidays included). **Since v0.44.0 the burn rate is the cost of a full working week:** ETC ÷ (the productive working days the ETC covers ÷ 5) — holidays out, each day weighted by its productivity factor, months the plan staffs only. See README "Intentional Divergences" item 4.

**Net Present Value (NPV) - P3**
```
=NPV(E4, D213:AN213)
```
Discounted value of future monthly costs.

**Note:** The spreadsheet passes the rate directly to Excel's NPV function with monthly cash flows. We intentionally diverge to treat the stored rate as annual and convert to monthly internally (see Part 8).

**Total Labor Hours - P4**
```
=SUM(D111:AN111)
```

#### Display Calculations (Rows 109-112)
These are display-friendly versions (in thousands):
- Row 109: Monthly cost / 1000
- Row 110: Cumulative cost / 1000  
- Row 111: Monthly hours
- Row 112: Cumulative hours

---

## Part 2: Domain Model Translation

### Core Entities

```typescript
// Labor Rates (Global Settings)
interface LaborRate {
  role: string;           // e.g., "BA", "IT-SoftEng"
  hourlyRate: number;     // dollars per hour (≥ 0; $0 valid for infrastructure roles)
}

// Holiday (Global Settings — non-work days subtracted from workday calculations)
interface Holiday {
  id: string;
  name: string;
  startDate: string;   // YYYY-MM-DD
  endDate: string;     // YYYY-MM-DD (same as startDate for single-day holidays)
}

interface Settings {
  discountRateAnnual: number;   // annual rate, default 0.03 (3%)
  laborRates: LaborRate[];
  holidays: Holiday[];          // non-work days subtracted from workday calcs (v0.8.0)
}

// Global Team Member Pool — stored once, referenced by projects
interface PoolMember {
  id: string;
  name: string;
  role: string;           // must match a LaborRate.role
  archived?: boolean;     // v0.25.0 — undefined or false = active; true = hidden from picker but still resolves in saved reforecasts
}

// Links a pool member into a project (one per allocation row)
interface ProjectAssignment {
  id: string;             // unique — MonthlyAllocation.memberId references this
  poolMemberId: string;   // references PoolMember.id
}

// Resolved Team Member — produced by joining ProjectAssignment + PoolMember.
// Used by calc engine, AllocationGrid, and charts.
interface TeamMember {
  id: string;             // assignment id (for allocation lookups)
  name: string;
  role: string;
}

// Monthly Allocation (user intent - never modified by productivity)
interface MonthlyAllocation {
  memberId: string;       // references ProjectAssignment.id
  month: string;          // ISO date (YYYY-MM)
  allocation: number;     // 0.0 to 1.0 (percentage as decimal)
}

// Productivity Window (web app enhancement - applied at calculation time only)
interface ProductivityWindow {
  id: string;
  startDate: string;      // ISO date
  endDate: string;        // ISO date
  factor: number;         // 0.0 to 1.0 (100% = full productivity)
}

// Reforecast Snapshot
interface Reforecast {
  id: string;
  name: string;
  createdAt: string;        // ISO datetime
  startDate: string;        // YYYY-MM-DD — first day of the reforecast window (v0.29.0; YYYY-MM pre-0.29.0)
  endDate: string;          // YYYY-MM-DD — last day of the reforecast window (v0.29.0)
  reforecastDate: string;   // ISO date (YYYY-MM-DD) — when this reforecast was prepared (v0.7.0)
  allocations: MonthlyAllocation[];
  assignments: ProjectAssignment[]; // per-reforecast team roster (v0.24.0; was project-level pre-0.11.0)
  productivityWindows: ProductivityWindow[];
  actualCost: number;       // per-reforecast actual cost (v0.6.0)
  baselineBudget: number;   // per-reforecast baseline budget (v0.7.0)
  actualsThroughDate?: string; // YYYY-MM-DD — ETC excludes costs through this date (v0.17.0)
  notes?: string;           // free-text narrative (v0.20.2)
  historicalCosts?: HistoricalCostEntry[]; // per-month breakdown (v0.22.0)
  charterBudget?: CharterBudget; // the last Charter Budget applied: answers and figures (v0.32.0); a typed budget leaves it, a copy carries it (v0.51.0)
}

// Project
interface Project {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  // baselineBudget removed in v0.7.0 — now lives in Reforecast
  // assignments removed in v0.24.0 (data version 0.11.0) — now lives in Reforecast
  reforecasts: Reforecast[];
  activeReforecastId: string | null;
  color?: ProjectColor; // optional Dashboard tile tint (v0.33.0, data version 0.15.0); absent = no tint
  archived?: boolean;   // v0.34.0 — undefined or false = active; true = hidden from the Dashboard grid by default
}
```

> **ProjectColor** (`'blue' | 'teal' | 'slate' | 'purple' | 'pink'`) is a curated Dashboard-tile tint palette that deliberately avoids the traffic-light status hues (red/amber/green/violet) so a user's organizing tint can never be mistaken for a health indicator. Palette class mappings live in `src/features/projects/lib/projectColors.ts`.

> **Where `color`, `archived` and dashboard order PERSIST (v0.42.0):** they are
> per-user **preferences**, not project data. In LOCAL mode they sit on the stored
> project object, as they always have — one browser, one reader. In CLOUD mode they
> live in the reader's own `myscrumbudget_settings/{uid}` document, under
> `projectPrefs` (keyed by project id), `projectOrder` (an array of ids) and a
> one-time `projectPrefsSeed` marker; **no project document carries any of the three
> any more**. They remain fields on the `Project` domain type because that is what
> every consumer reads — the cloud read path fills them in for the reader who asked.
>
> Until v0.42.0 all three lived on the shared project document, so one member's
> colour, archive or drag changed what every other member saw, and an archive hid
> the project from the owner's own dashboard. On a reader's first load after the
> release, what they can see is copied once into their own preferences (the marker
> records that it happened) and no document value is read for them again.
>
> ⚠️ The Firestore rules still ALLOW `color`, `archived` and `order` on project
> documents, deliberately: dropping them from the allowlist before the stored
> documents are cleaned would deny any full replace of a document that still carries
> them and leave the fields undeletable by any client.

> **Per-reforecast windows (v0.29.0):** Each `Reforecast` now owns its `startDate` and
> `endDate` (both YYYY-MM-DD). These fields drive the allocation grid columns, the calc
> engine's month range and `getMonthlyWorkHours` inputs, and the chart x-axis. The project's
> `startDate` / `endDate` are soft defaults only — they seed new reforecasts and provide
> display context but no longer affect existing reforecasts' runtime behavior. Editing the
> project does not cascade. The reforecast toolbar's confirmation dialog surfaces exact
> "from → to" adjustments before applying a window change (allocations / historical-cost
> entries trimmed, `reforecastDate` clamped forward when appropriate, `actualsThroughDate`
> clamped to the new range, productivity windows that fall fully outside are flagged
> visually but never auto-deleted).
>
> **Snapshot semantics (v0.24.0):** Each `Reforecast` owns its own `assignments` array.
> Removing a member from the active reforecast does not affect sibling reforecasts.
> Assignment IDs are preserved when reforecasts are cloned (`createNewReforecast` deep-clones
> source assignments verbatim) so that `MonthlyAllocation.memberId` references continue to resolve.
>
> **Firestore backward compatibility:** Legacy docs written under `schemaVersion: 1` stored
> `assignments` at the document root. `docToProject()` hydrates these into reforecast-scoped
> assignments on read (deep-cloned per reforecast). New writes use `schemaVersion: 2` and
> never write the top-level field. Per-reforecast assignments win when both legacy and modern
> fields are present (idempotency).
>
> **Archive semantics (v0.25.0):** `PoolMember.archived?: boolean` is a soft-delete flag for
> retired team members. Archived members are hidden from the `+ Add member` picker dropdown
> (in `AllocationGridAddRow` only — never upstream) but continue to resolve normally in any
> saved reforecast that already references them. The archived flag is dropped at the
> `resolveAssignments` boundary (the resolver returns `TeamMember` without an archived field),
> so calc engine, charts, and AllocationGridRow are agnostic to archive state. The picker
> filter MUST stay in `AllocationGridAddRow`; lifting it upstream would silently break
> historical reforecasts (saved assignments referencing archived poolMemberIds would render
> as `(Unknown)` because the resolver couldn't find the member in the filtered pool).

> **Charter Budget after work has started (v0.51.0):** the budget is `actualCost` plus the chosen
> percentile of the work that is left (`wholeBudget`). `charterBudgetAmount` is that whole budget;
> `etcAtCalculation`, `adjustedCostBasis`, `derivedSigma` and `medianAmount` still describe the
> remaining work alone. An Apply also records `actualCostAtCalculation`, `actualsThroughAtCalculation`
> (the key is absent without a date) and, once work has started, `budgetChange`: the budget it
> replaced, what that budget expected the project to cost, and spending against plan since then. All
> are optional, so there was no data-version bump.
>
> The rules live in `src/features/projects/lib/charterChange.ts`, a pure module. The page calls
> `describeCharter` once and passes the result to the tile and the panel; the panel adds the answers
> on screen with `describeChange`. Three rules matter to anyone changing it:
> - **A record is usable exactly when an import would accept it** (`isUsableCharterBudget`). Any
>   other record counts as absent, and is dropped by a copy or a typed budget.
> - **Spending is compared with the plan the budget was set on:** the first created of the reforecasts
>   whose record has the same `calculatedAt`. Tidying past months in a later copy changes nothing.
> - **Another reforecast's record gives the old figures only if its amount is the current budget.**
>   Otherwise it gives its answers alone, and the table shows a dash for what is not known.
>
> `chanceWithin` in `src/lib/calc/charterBudget.ts` inverts the percentile functions. The chance it
> gives appears in the panel only, never on a tile or in the printed report.

### Calculated Values

```typescript
interface MonthlyCalculation {
  month: string;
  cost: number;
  hours: number;
  cumulativeCost: number;
  cumulativeHours: number;
  productivityFactor: number; // factor applied to this month's working days (v0.43.0)
}

interface ProjectMetrics {
  etc: number;              // Estimate to Complete
  eac: number;              // Estimate at Completion
  variance: number;         // EAC - Baseline
  variancePercent: number;
  budgetRatio: number;      // Baseline / EAC (see note below)
  weeklyBurnRate: number;
  npv: number;
  totalHours: number;
  monthlyData: MonthlyCalculation[];
  plannedCostToDate: number | null; // plan's cost through Actuals Through (v0.44.0)
}
```

### Metrics Glossary

| Metric | Formula | Interpretation |
|--------|---------|----------------|
| ETC | Sum of forecasted costs | Remaining spend |
| EAC | AC + ETC | Total expected spend |
| Variance | EAC - Baseline | Over/under budget ($) |
| Budget Ratio | Baseline / EAC | >1 = under budget, <1 = over |
| Weekly Burn Rate | ETC / (productive working days the ETC covers / 5) | Cost of a full working week of the plan; ETC ÷ rate = weeks of work left (v0.44.0) |
| Planned to Date | Plan's cost from reforecast start through Actuals Through | Actual Cost − Planned to Date = spend vs plan, shown on the Actual Cost tile (v0.44.0) |

**Note:** This tool does not implement full Earned Value Management (EVM). 
There is no earned value tracking or CPI/SPI in the traditional sense. 
The "Budget Ratio" compares your forecast to your baseline, not earned value to actual cost.

### Productivity Windows

Productivity windows apply a multiplier (0-100%) to a date range. 
This uniformly reduces both **hours** and **cost** for affected months.

**Applied per working day (v0.43.0).** A month's factor is the average, over the
same working days its hours come from (`getMonthlyWorkingDays`: weekdays inside the
reforecast window, after any Actuals Through cutoff, that are not holidays), of the
lowest window factor covering each day. Weekends and holidays carry no hours, so a
window over them changes nothing — entering time off as a holiday, a 0% window, or
both gives identical results. Before v0.43.0 the factor was averaged over all calendar
days and then multiplied into hours that already excluded holidays, which double-counted
holidays, reduced hours for weekends, and under-applied a window used on its own.

Use cases:
- Holiday periods (e.g., December at 50%)
- Onboarding ramp-up (e.g., first month at 25%)
- Part-time availability windows

**Important:** Productivity affects the *effective* output at calculation time, not the stored allocations. Allocations always represent user intent.

### Discount Rate

The discount rate is stored as an **annual** rate (e.g., 0.03 = 3% per year).
NPV calculation converts this to a monthly rate internally (annual / 12).

Note: The original spreadsheet passes the rate directly to Excel's NPV function
with monthly cash flows, which technically applies it per-period. We intentionally
diverge to use standard annual rate semantics.

---

## Part 3: JSON Schema & LocalStorage Keys

### LocalStorage Keys

| Key | Type | Description |
|-----|------|-------------|
| `msb:settings` | Settings | Global app settings |
| `msb:teamPool` | PoolMember[] | Global team member pool |
| `msb:projects` | Project[] | All projects |
| `msb:version` | string | Data schema version for migrations |

### JSON Schema

```typescript
// Full application state
interface AppState {
  version: string;        // Schema version (e.g., "0.6.0")
  settings: Settings;
  teamPool: PoolMember[];
  projects: Project[];
}

// Example stored data
const exampleState: AppState = {
  version: "0.6.0",
  settings: {
    discountRateAnnual: 0.03,
    laborRates: [
      { role: "BA", hourlyRate: 75 },
      { role: "IT-SoftEng", hourlyRate: 100 },
      { role: "IT-Security", hourlyRate: 90 },
      { role: "IT-DevOps", hourlyRate: 80 },
      { role: "Manager", hourlyRate: 150 },
      { role: "PMO", hourlyRate: 120 }
    ],
    holidays: [
      { id: "hol_001", name: "Memorial Day", startDate: "2026-05-25", endDate: "2026-05-25" }
    ]
  },
  teamPool: [
    { id: "tm_001", name: "Aaliyah", role: "BA" },
    { id: "tm_002", name: "Ethan", role: "IT-SoftEng" }
  ],
  projects: [{
    id: "proj_001",
    name: "Alpha Project",
    startDate: "2026-06-15",
    endDate: "2027-07-15",
    // baselineBudget removed — now lives in Reforecast
    // assignments removed in v0.24.0 — now lives in Reforecast (each is a snapshot)
    reforecasts: [{
      id: "rf_001",
      name: "Q3 2026 Reforecast",  // (example pre-v0.29.0 startDate format follows)
      createdAt: "2026-07-01T10:00:00Z",
      startDate: "2026-06",
      reforecastDate: "2026-07-01",
      assignments: [
        { id: "tm_001", poolMemberId: "tm_001" },
        { id: "tm_002", poolMemberId: "tm_002" }
      ],
      allocations: [
        { memberId: "tm_001", month: "2026-06", allocation: 0.25 },
        { memberId: "tm_001", month: "2026-07", allocation: 0.50 },
        { memberId: "tm_002", month: "2026-06", allocation: 0.40 }
      ],
      productivityWindows: [],
      actualCost: 200000,
      baselineBudget: 1000000
    }],
    activeReforecastId: "rf_001"
  }]
};
```

---

## Part 4: Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              BROWSER (Client)                                │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌────────────────────────────────────────────────────────────────────────┐ │
│  │                         Next.js App Router                              │ │
│  │                                                                         │ │
│  │   /                    → Projects (project list, summary)               │ │
│  │   /projects/[id]       → Project detail + reforecast view               │ │
│  │   /projects/[id]/edit  → Edit project metadata                          │ │
│  │   /team                → Global team member pool management             │ │
│  │   /settings            → Global settings (rates, hours/month)           │ │
│  │   /about               → About page                                    │ │
│  │   /changelog           → Version changelog                             │ │
│  │                                                                         │ │
│  └────────────────────────────────────────────────────────────────────────┘ │
│                                     │                                        │
│                                     ▼                                        │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │                         Feature Modules                                  ││
│  │                                                                          ││
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐ ││
│  │  │   projects/  │  │  reforecast/ │  │   settings/  │  │    team/    │ ││
│  │  ├──────────────┤  ├──────────────┤  ├──────────────┤  ├─────────────┤ ││
│  │  │ components/  │  │ components/  │  │ components/  │  │ components/ │ ││
│  │  │ hooks/       │  │ hooks/       │  │ hooks/       │  │ hooks/      │ ││
│  │  │ types.ts     │  │ types.ts     │  │ types.ts     │  │ types.ts    │ ││
│  │  └──────────────┘  └──────────────┘  └──────────────┘  └─────────────┘ ││
│  │                                                                          ││
│  └─────────────────────────────────────────────────────────────────────────┘│
│                                     │                                        │
│                                     ▼                                        │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │                          Shared Layer                                    ││
│  │                                                                          ││
│  │  ┌─────────────────┐  ┌──────────────────┐  ┌────────────────────────┐  ││
│  │  │   lib/calc/     │  │   lib/storage/   │  │    components/         │  ││
│  │  ├─────────────────┤  ├──────────────────┤  ├────────────────────────┤  ││
│  │  │ costs.ts        │  │ repository.ts    │  │ MigrationGuard.tsx     │  ││
│  │  │ metrics.ts      │  │ localStorage.ts  │  │ charts/                │  ││
│  │  │ npv.ts          │  │ migrations.ts    │  │   MonthlyCostBarChart  │  ││
│  │  │ productivity.ts │  │ firestoreRepo.ts │  │   CumulativeCostLine   │  ││
│  │  │ allocationMap.ts│  │ types.ts         │  │   ChartTooltip         │  ││
│  │  │ index.ts        │  │                  │  │   svg-utils.ts         │  ││
│  │  └─────────────────┘  └──────────────────┘  └────────────────────────┘  ││
│  │                                                                          ││
│  │  ┌─────────────────┐  ┌──────────────────┐  ┌────────────────────────┐  ││
│  │  │    lib/utils/   │  │     types/       │  │     hooks/             │  ││
│  │  ├─────────────────┤  ├──────────────────┤  ├────────────────────────┤  ││
│  │  │ dates.ts        │  │ domain.ts        │  │ useDebouncedSave.ts    │  ││
│  │  │ format.ts       │  │ storage.ts       │  │ useDarkMode.ts         │  ││
│  │  │ id.ts           │  │                  │  │                        │  ││
│  │  │ teamResolution  │  │                  │  │                        │  ││
│  │  └─────────────────┘  └──────────────────┘  └────────────────────────┘  ││
│  │                                                                          ││
│  └─────────────────────────────────────────────────────────────────────────┘│
│                                     │                                        │
│                                     ▼                                        │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │                         LocalStorage                                     ││
│  │                                                                          ││
│  │    msb:settings    msb:teamPool    msb:projects    msb:version          ││
│  │                                                                          ││
│  └─────────────────────────────────────────────────────────────────────────┘│
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘

                              Future Extensions
                                     │
        ┌────────────────────────────┼────────────────────────────┐
        ▼                            ▼                            ▼
┌───────────────┐          ┌─────────────────┐          ┌─────────────────┐
│   IndexedDB   │          │  XLSX Import    │          │  Backend API    │
│   Adapter     │          │  (timecards)    │          │  Adapter        │
└───────────────┘          └─────────────────┘          └─────────────────┘
```

---

## Part 5: Feature-Based Folder Layout

```
src/
├── app/                              # Next.js App Router
│   ├── layout.tsx                   # Root layout (nav + MigrationGuard)
│   ├── page.tsx                     # Dashboard (project list)
│   ├── projects/
│   │   ├── [id]/
│   │   │   ├── page.tsx             # Project detail + allocation grid + charts
│   │   │   └── edit/
│   │   │       └── page.tsx         # Edit project metadata
│   │   └── new/
│   │       └── page.tsx             # Create project
│   ├── team/
│   │   └── page.tsx                 # Global team pool management
│   ├── settings/
│   │   └── page.tsx                 # Global settings
│   ├── about/
│   │   └── page.tsx                 # About page
│   └── changelog/
│       └── page.tsx                 # Version changelog
│
├── features/                         # Feature modules
│   ├── projects/
│   │   ├── components/
│   │   │   ├── ProjectCard.tsx      # Dashboard project card
│   │   │   ├── ProjectForm.tsx      # Create/edit form
│   │   │   ├── ProjectSummary.tsx   # Metrics summary in project detail
│   │   │   ├── ForecastMetricsPanel.tsx  # ETC/EAC/variance display
│   │   │   └── DeleteProjectDialog.tsx
│   │   ├── hooks/
│   │   │   ├── useProjects.ts       # Project list CRUD
│   │   │   ├── useProject.ts        # Single project with debounced save
│   │   │   └── useProjectMetrics.ts # Calculation hook (resolves assignments)
│   │   └── __tests__/
│   │       └── projects.test.ts
│   │
│   ├── reforecast/
│   │   ├── components/
│   │   │   ├── AllocationGrid.tsx   # Spreadsheet-like allocation grid (sort, drag reorder, sticky columns)
│   │   │   ├── ReforecastToolbar.tsx # Reforecast switcher + create/delete
│   │   │   └── DeleteReforecastDialog.tsx  # Confirmation dialog
│   │   ├── hooks/
│   │   │   └── useReforecast.ts     # Reforecast CRUD + allocation management
│   │   └── lib/
│   │       └── gridHelpers.ts       # Pure helpers for grid selection/fill/colors
│   │
│   ├── team/
│   │   ├── components/
│   │   │   ├── AddPoolMemberForm.tsx  # Add member to global pool
│   │   │   ├── PoolMemberTable.tsx    # Pool member list with edit/delete
│   │   │   └── RoleSelect.tsx         # Role dropdown
│   │   ├── hooks/
│   │   │   ├── useTeam.ts            # Project-level assignment management (sort, reorder)
│   │   │   └── useTeamPool.ts        # Global pool CRUD with in-use guard
│   │   └── __tests__/
│   │       └── team.test.ts
│   │
│   └── settings/
│       ├── components/
│       │   ├── RateTable.tsx          # Labor rate editor (collapsible)
│       │   ├── HolidayTable.tsx       # Holiday calendar editor (collapsible)
│       │   ├── SettingsForm.tsx       # Discount rate
│       │   └── DataPortability.tsx    # JSON export/import
│       └── hooks/
│           └── useSettings.ts
│
├── lib/                              # Shared utilities
│   ├── calc/                         # Pure calculation functions
│   │   ├── costs.ts                 # Cost calculations
│   │   ├── metrics.ts               # EAC, ETC, budget ratio, burn rate
│   │   ├── npv.ts                   # NPV (annual → monthly conversion)
│   │   ├── productivity.ts          # Productivity factor lookup
│   │   ├── allocationMap.ts         # Pre-aggregated allocation map
│   │   ├── index.ts                 # Re-exports (calculateProjectMetrics)
│   │   └── __tests__/
│   │       ├── costs.test.ts
│   │       ├── metrics.test.ts
│   │       ├── npv.test.ts
│   │       ├── productivity.test.ts
│   │       ├── allocationMap.test.ts
│   │       ├── spreadsheet-parity.test.ts  # Golden-file tests
│   │       ├── edge-cases.test.ts         # Zero-budget, orphaned, single-month
│   │       └── fixtures/
│   │           └── spreadsheet-1.5.ts
│   │
│   ├── storage/                      # Persistence layer
│   │   ├── repository.ts            # Abstract interface
│   │   ├── localStorage.ts          # LocalStorage implementation
│   │   ├── firestoreRepo.ts         # Firestore implementation
│   │   ├── migrations.ts            # Version migrations (v1→v0.2.0)
│   │   └── __tests__/
│   │       ├── localStorage.test.ts
│   │       └── migrations.test.ts
│   │
│   ├── utils/
│   │   ├── dates.ts                 # Date/month manipulation
│   │   ├── format.ts                # Number/currency formatting
│   │   ├── id.ts                    # ID generation
│   │   ├── teamResolution.ts        # resolveAssignments, getActiveReforecast
│   │   └── __tests__/
│   │       ├── teamResolution.test.ts
│   │       ├── holidays.test.ts       # countHolidayWorkdays tests
│   │       └── dates.test.ts          # Workday and holiday-aware tests
│   └── constants.ts                 # App version, name, description
│
├── components/                       # Shared components
│   ├── MigrationGuard.tsx           # Runs migrations before rendering
│   ├── AppShell.tsx                 # SPERT® Suite frame: brand row, nav row, notices, main, footer (v0.45.0)
│   ├── Footer.tsx                   # App footer (version, copyright, GPL)
│   ├── CostByPeriodTable.tsx        # Annual cost breakout table
│   └── charts/
│       ├── MonthlyCostBarChart.tsx   # SVG bar chart
│       ├── CumulativeCostLineChart.tsx  # SVG line chart
│       ├── ChartTooltip.tsx          # Hover tooltip
│       ├── svg-utils.ts             # Chart math utilities
│       └── __tests__/
│           └── svg-utils.test.ts
│
├── hooks/                            # Shared hooks
│   ├── useDebouncedSave.ts          # Generic debounced persistence
│   └── useDarkMode.ts               # Dark mode toggle
│
├── types/
│   ├── domain.ts                    # Core domain types
│   └── storage.ts                   # LocalStorage key constants
│
├── test/
│   └── setup.ts                     # Vitest setup (jsdom localStorage mock)
│
└── styles/
    └── globals.css                  # Tailwind + custom styles
```

---

## Part 6: MVP Feature List

### Phase 1: Core Data & Settings (Sprint 1 — DONE)
- [x] Global settings management (hours/month, discount rate)
- [x] Labor rate table CRUD
- [x] LocalStorage persistence with migration support
- [x] Data export/import (JSON)

### Phase 2: Projects (Sprint 2 — DONE)
- [x] Create/edit/delete projects
- [x] Project metadata (name, dates, baseline budget, actual cost)
- [x] Project list dashboard

### Phase 3: Team Management (Sprint 3 — DONE)
- [x] Global team member pool (add/edit/remove on /team page)
- [x] Project assignments via pool picker in allocation grid
- [x] Role assignment with rate lookup
- [x] Same pool member can be added to a project multiple times
- [x] Pool member edits sync across all projects
- [x] Deletion blocked if pool member is in use

### Phase 4: Forecasting (Sprint 3 — DONE)
- [x] Monthly allocation grid (spreadsheet-like)
- [x] Inline cell editing (double-click or type)
- [x] Multi-cell selection (click-drag, shift-click)
- [x] Excel-like drag-to-fill handle
- [x] Auto-calculation of costs and hours (summary rows)
- [x] Sortable "Team Member" column header (cycles: None → Name A→Z → Role→Name → None; persists order)
- [x] Drag-to-reorder team member rows via inline grip handle (⠿)
- [x] Sticky name column (frozen pane) with z-index layering for selected cell outlines

### Phase 5: Metrics & Calculations (Sprint 4 — DONE)
- [x] ETC, EAC calculations
- [x] Variance vs baseline
- [x] Budget ratio calculation
- [x] Weekly burn rate (based on active months — *since v0.43.0, calendar weeks of the remaining forecast window*)
- [x] NPV calculation (annual rate converted to monthly)
- [x] Golden-file spreadsheet parity tests (157 tests)

### Phase 6: Visualization (Sprint 5 — DONE)
- [x] Monthly cost bar chart (SVG)
- [x] Cumulative cost line chart (SVG)
- [x] Chart tooltips with formatted values
- [x] Summary rows in allocation grid (monthly cost + hours)

### Phase 7: Reforecast Snapshots (Sprint 6 — DONE)
- [x] Create named reforecasts
- [x] Switch between reforecasts
- [x] Copy allocation from previous reforecast

### Phase 8: Productivity Windows (Sprint 7 — DONE)
- [x] Define productivity limitation periods
- [x] Apply factor to affected months (both hours and cost)
- [x] Visual indication on allocation grid
- [x] Keyboard navigation for allocation grid
- [x] README with domain glossary

### Phase 9: UX Polish & Branding (Sprint 8 — DONE)
- [x] Footer with copyright, version link, GPL notice
- [x] About page with app description, author, GitHub link, privacy
- [x] Changelog page with versioned release history
- [x] TM trademark branding on MyScrumBudget name
- [x] Cost-by-Period table (annual spend breakout below charts)
- [x] Dashboard drag-to-reorder project tiles
- [x] Team pool table sort by name
- [x] Currency formatting in project form (click-to-edit)
- [x] Auto-set end date from start date (nextBusinessDay)
- [x] Cumulative cost chart includes actual cost offset
- [x] ETC displayed in project summary bar
- [x] Default copy-from forecast to most recent reforecast
- [x] Debounced save flush on unmount (prevents stale data)
- [x] Codebase refactoring (deduplication, shared utilities)
- [x] 190 passing tests across 14 test files

### Phase 10: Bug Fixes, Accessibility & UX (Sprint 9 — DONE)
- [x] Last reforecast deletion guard (prevents deleting the only reforecast)
- [x] Negative budget/actual cost validation (HTML min, JS clamp, submit-time check)
- [x] Import runs migrations before persisting (DataPortability uses runMigrations)
- [x] Mobile navigation sidebar with hamburger menu (responsive, md: breakpoint)
- [x] Empty states with dashed borders and hint text (AllocationGrid, PoolMemberTable, ForecastMetricsPanel)
- [x] Confirmation dialog for reforecast deletion (DeleteReforecastDialog)
- [x] Color-only information remediation (Unicode indicators + text labels on variance/ratio/EAC)
- [x] Skip-to-content link (keyboard-accessible, hidden until focused)
- [x] Drag-to-reorder keyboard alternative (move up/down buttons on project cards)
- [x] Edge case tests (zero-budget, single-month, orphaned assignments, productivity windows, import round-trip)
- [x] 204 passing tests across 15 test files

### Phase 11: Workday-Based Calculation Engine (Sprint 10 — DONE)
- [x] Replaced fixed `hoursPerMonth` setting with workday-based calculation (Mon-Fri × 8 hrs/day)
- [x] Partial first/last months clipped to project start/end dates
- [x] Removed "Working Hours per Month" input from Settings page
- [x] Data migration v0.3.0 strips `hoursPerMonth` from stored settings
- [x] New `countWorkdays()` and `getMonthlyWorkHours()` date utilities
- [x] Confirmation dialog for team member removal from allocation grid
- [x] Empty pool shows link to Team Pool page instead of dead-end dropdown
- [x] Consistent add-member UX (always uses grid table row)
- [x] Recomputed golden-file regression test values for workday-based engine
- [x] 224 passing tests across 16 test files

### Phase 12: Per-Reforecast Actual Cost (Sprint 11 — DONE)
- [x] Moved `actualCost` from `Project` into each `Reforecast` for point-in-time cost snapshots
- [x] Data migration v0.4.0 moves existing actualCost to active reforecast, creates Baseline for projects without reforecasts
- [x] Inline-editable Actual Cost in project summary bar (click-to-edit)
- [x] Switching reforecasts updates Actual Cost, EAC, charts, and cost table
- [x] Creating a reforecast from an existing one copies its actualCost
- [x] Removed Actual Cost from project create/edit form
- [x] Every new project auto-creates a Baseline reforecast with $0 actual cost

### Phase 13: Per-Reforecast Budget + Reforecast Date (Sprint 12 — DONE)
- [x] Moved `baselineBudget` from `Project` into each `Reforecast` for per-snapshot budget tracking
- [x] Added `reforecastDate` (user-editable, defaults to today) to record when the reforecast was prepared
- [x] Data migration v0.5.0 copies baselineBudget into all reforecasts, derives reforecastDate from createdAt
- [x] Dashboard project tiles now show metrics from the most-recent reforecast by reforecastDate
- [x] Inline-editable Baseline Budget in project summary bar (click-to-edit)
- [x] Reforecast Date picker in toolbar alongside reforecast dropdown
- [x] Switching reforecasts updates Baseline Budget, variance, budget ratio, and chart budget line
- [x] Creating a reforecast copies the source budget; reforecastDate always defaults to today
- [x] 328 passing tests across 18 test files

### Phase 14: Holiday Calendar (Sprint 13 — DONE)
- [x] Global holiday calendar in Settings (name, start date, end date per holiday)
- [x] `Holiday` interface added to `Settings` type
- [x] `countHolidayWorkdays()` utility counts holiday workdays within a date range (deduplicates overlapping entries)
- [x] `getMonthlyWorkHours()` gains optional `holidays` parameter — subtracts holiday workdays from available hours
- [x] Holidays threaded through calc engine via `settings.holidays` in `calculateProjectMetrics()`
- [x] Weekend holidays silently ignored (no effect on workday count)
- [x] Data migration v0.6.0 adds `holidays: []` to settings
- [x] HolidayTable component with inline editing, delete confirmation, sorted by start date
- [x] Dates displayed as MM/DD/YYYY; stored as YYYY-MM-DD
- [x] Start date auto-fills end date for single-day holiday convenience
- [x] Both RateTable and HolidayTable collapsible (default collapsed) with chevron + count badge
- [x] Add buttons disabled until validation passes (both tables)
- [x] 364 passing tests across 19 test files

### Allocation Grid Row Sorting & Reorder (v0.8.0)
- [x] Sortable "Team Member" column header — click cycles: None → Name A→Z → Role→Name → None
- [x] Sort is a one-time reorder action that persists `project.assignments` order (not a view-only filter)
- [x] Inline drag handle (⠿) on each row for manual reorder (HTML5 drag-and-drop)
- [x] `reorderAssignments()` and `sortAssignments()` in `useTeam` hook
- [x] Sticky name column (CSS `position: sticky; left: 0`) for horizontal scrolling
- [x] Selected/focused cells use `z-20` to render outline above sticky columns (`z-10`)

### Deferred (Future)
- XLSX timecard import (with project alias mapping)
- Database backend (beyond Firestore)

---

## Part 7: Incremental Build Plan

### Sprint 1: Foundation — COMPLETE (v0.1.0)
**Goal**: Basic app shell with data persistence

Delivered:
- Next.js 16 + TypeScript strict + Tailwind CSS v4 + Vitest
- localStorage repository with async interface and migration support
- Settings page with rate table editor
- JSON export/import (DataPortability component)
- MigrationGuard component (runs migrations before rendering)

### Sprint 2: Projects — COMPLETE (v0.1.0)
**Goal**: Project CRUD and dashboard

Delivered:
- Dashboard with project cards (ETC, EAC, team count, variance)
- Project create/edit/delete flows
- Project detail page with allocation grid and charts

### Sprint 3: Team & Allocations — COMPLETE (v0.1.1 → v0.2.0)
**Goal**: Team management and allocation grid

Delivered:
- Global team member pool (/team page) with CRUD
- Pool-to-project assignment via allocation grid picker
- resolveAssignments() helper (joins assignments + pool → TeamMember[])
- Allocation grid with inline editing, multi-cell selection, drag-to-fill
- v0.2.0 migration (extracts pool from embedded teamMembers, rewrites to assignments)
- Removed Core/Extended type classification (deferred for future if needed)

### Sprint 4: Calculations — COMPLETE (v0.1.2)
**Goal**: Full calculation engine

Delivered:
- Pure calc functions: costs, metrics, NPV, productivity, allocationMap
- calculateProjectMetrics orchestrator (accepts explicit teamMembers param)
- ForecastMetricsPanel with live-updating ETC/EAC/variance/burn rate/NPV
- 157 unit tests including golden-file spreadsheet parity tests

### Sprint 5: Visualization — COMPLETE (v0.1.3)
**Goal**: Charts and data display

Delivered:
- SVG MonthlyCostBarChart with tooltips
- SVG CumulativeCostLineChart with baseline reference line
- Allocation grid summary rows (monthly cost + hours)
- Chart tooltip component with formatted values

### Sprint 6: Reforecasts — COMPLETE (v0.3.0)
**Goal**: Snapshot management

Delivered:
- Reforecast creation UI with ReforecastToolbar and NewReforecastDialog
- Reforecast switching via dropdown
- Copy allocations from previous reforecast (deep-clone with new IDs)
- 12 reforecast management tests

### Sprint 7: Productivity & Polish — COMPLETE (v0.3.0)
**Goal**: Productivity windows + UX polish

Delivered:
- Productivity window CRUD (ProductivityWindowPanel with add/edit/delete)
- Calculation adjustment already wired (getProductivityFactor per month)
- Amber visual indicators on allocation grid for months with reduced productivity
- Keyboard navigation (arrow keys, Enter, Tab, Delete, digit-to-edit)
- Error handling and validation in forms
- README.md with domain glossary and intentional divergences
- 183 total tests (up from 157)

### Sprint 8: UX Polish & Branding — COMPLETE (v0.3.0)
**Goal**: App branding, navigation, and UX refinements

Delivered:
- Footer component (copyright, GPL, version link to changelog)
- About page (/about) with app description, privacy, author, GitHub link
- Changelog page (/changelog) with versioned release history
- TM trademark branding on MyScrumBudget name throughout app
- Cost-by-Period table — annual spend breakout below cost charts
- Dashboard drag-to-reorder project tiles (persisted to localStorage)
- Team pool table sorted alphabetically
- Currency formatting in project form inputs (click-to-edit pattern)
- Auto-set end date via nextBusinessDay when start date changes
- Cumulative cost chart now offsets by actual cost (EAC trajectory)
- ETC metric displayed in project summary bar
- New reforecast defaults copy-from to most recent reforecast
- useDebouncedSave flush on unmount (prevents stale data on navigation)
- Codebase refactoring: extracted shared utilities (formatShortMonth, nextBusinessDay, getActiveReforecast, chart layout constants), consolidated imports, renamed DATA_VERSION
- 190 total tests across 14 test files

### Sprint 9: Bug Fixes, Accessibility & UX — COMPLETE (v0.4.0)
**Goal**: Harden edge cases, improve accessibility, add mobile nav

Delivered:
- Last reforecast deletion guard (hook + UI: hides Delete button when only one reforecast)
- Negative budget/actual cost validation (3-layer: HTML min attr, JS clamp on change, submit-time check)
- Import migrations: DataPortability now runs `runMigrations()` before `importAll()`
- Mobile-responsive sidebar (Sidebar.tsx client component with hamburger toggle, overlay backdrop)
- Empty states with dashed borders and hint text (AllocationGrid, PoolMemberTable, ForecastMetricsPanel)
- Reforecast deletion confirmation dialog (DeleteReforecastDialog.tsx, mirrors DeleteProjectDialog pattern)
- Color-only information fix: Unicode triangles (▲/▼) and text labels ("over budget"/"under budget") on variance, ratio, and EAC
- Skip-to-content link in layout (hidden until keyboard-focused)
- Keyboard-accessible project reordering (move up/down buttons flanking drag handle)
- Edge case tests: zero-budget projects, single-month projects, orphaned assignments, non-overlapping productivity windows, import/export round-trip, migration-on-import
- 204 total tests across 15 test files

### Sprint 10: Workday-Based Calculation Engine — COMPLETE (v0.5.0)
**Goal**: Replace fixed hoursPerMonth with calendar-based workday calculation

Delivered:
- Replaced fixed `hoursPerMonth` setting (default 160) with workday-based engine: `countWorkdays(start, end) × HOURS_PER_DAY`
- Partial first/last months clipped to project start/end dates (a 2-day project now calculates correctly: 2 workdays × 8 × $100 = $1,600 instead of $16,000)
- `HOURS_PER_DAY = 8` constant in `lib/constants.ts` (not configurable)
- New date utilities: `countWorkdays()`, `getMonthlyWorkHours()` in `lib/utils/dates.ts`
- Removed "Working Hours per Month" input from Settings page
- Removed `hoursPerMonth` from `Settings` interface and `DEFAULT_SETTINGS`
- Data migration v0.3.0 strips `hoursPerMonth` from stored settings
- Confirmation dialog for team member removal from allocation grid (DeleteAssignmentDialog.tsx)
- Empty pool: link to Team Pool page instead of dead-end dropdown
- Consistent add-member UX: removed standalone empty-state UI, always uses grid table row
- Recomputed all golden-file regression test values for workday-based engine
- New dates.test.ts with 19 tests for workday utilities
- 224 total tests across 16 test files

### Sprint 11: Per-Reforecast Actual Cost — COMPLETE (v0.6.0)
**Goal**: Move actualCost from project-level into each reforecast snapshot

Delivered:
- Moved `actualCost` from `Project` interface into `Reforecast` interface
- Data migration v0.4.0: moves project.actualCost to active reforecast (others get 0); creates Baseline for projects without reforecasts
- `updateActualCost` callback in `useReforecast` hook updates active reforecast's actualCost
- Inline-editable Actual Cost in project summary bar (click-to-edit pattern)
- Switching reforecasts updates Actual Cost, EAC, variance, charts, and cost table
- Creating a reforecast from an existing one copies its actualCost
- Removed Actual Cost from ProjectForm (create/edit) — only Baseline Budget remains
- Every new project auto-creates a Baseline reforecast with $0 actual cost
- Updated all 16 test files with new migration and actualCost-per-reforecast tests

### Sprint 12: Per-Reforecast Budget + Reforecast Date — COMPLETE (v0.7.0)
**Goal**: Move baselineBudget into each reforecast, add reforecastDate, dashboard uses most-recent reforecast

Delivered:
- Moved `baselineBudget` from `Project` interface into `Reforecast` interface
- Added `reforecastDate: string` (ISO date) to `Reforecast` — user-editable, defaults to today
- Data migration v0.5.0: copies project.baselineBudget into all reforecasts, derives reforecastDate from createdAt
- `getMostRecentReforecast(project)` helper sorts by reforecastDate desc with createdAt tie-breaking
- Dashboard `ProjectCard` uses most-recent reforecast for metrics (not activeReforecastId)
- `updateBaselineBudget` and `updateReforecastDate` callbacks in `useReforecast` hook
- Inline-editable Baseline Budget in project summary bar (click-to-edit, same pattern as Actual Cost)
- Reforecast Date `<input type="date">` added to ReforecastToolbar alongside dropdown
- Edit page reads/writes baselineBudget to/from active reforecast
- Shared reforecast factory (`createBaselineReforecast`, `createNewReforecast`) updated for both fields
- 328 passing tests across 18 test files

### Sprint 13: Holiday Calendar — COMPLETE (v0.8.0)
**Goal**: Global holiday calendar that subtracts non-work days from cost calculations

Delivered:
- `Holiday` interface (id, name, startDate, endDate) added to `Settings`
- `countHolidayWorkdays()` in `dates.ts` — counts holiday workdays within a date range, using `Set<string>` for deduplication
- `getMonthlyWorkHours()` updated with optional `holidays` parameter (backward compatible default `[]`)
- `Math.max(0, ...)` guard prevents negative hours from excessive holidays
- Single-line threading in `lib/calc/index.ts` — passes `settings.holidays` to `getMonthlyWorkHours()`
- `countWorkdays()` intentionally NOT modified — holidays handled at `getMonthlyWorkHours()` level only, preserving `getProductivityFactor()` behavior
- Data migration v0.6.0 adds `holidays: []` to settings
- `HolidayTable.tsx` — CRUD table matching RateTable pattern with inline editing, delete confirmation, start-date-to-end-date auto-fill
- Dates displayed as MM/DD/YYYY in table rows; stored as YYYY-MM-DD for sorting
- Both RateTable and HolidayTable made collapsible (default collapsed) with rotating chevron + count badge
- Add buttons disabled until validation passes on both tables
- Date input placeholder text styled to match text input placeholder color
- 15 new `countHolidayWorkdays` tests, 8 new `getMonthlyWorkHours` holiday tests, 2 migration tests
- 364 total tests across 19 test files

### Allocation Grid Sorting & Reorder — COMPLETE (v0.8.0)
**Goal**: Sortable column header and drag-to-reorder for team member rows

Delivered:
- Sortable "Team Member" column header — click cycles through None → Name A→Z → Role→Name → None
- Sorting physically reorders `project.assignments` and persists (one-time action, not a view filter)
- Inline drag handle (⠿) in name cell for manual row reorder (HTML5 drag-and-drop, same pattern as dashboard project cards)
- `reorderAssignments(orderedIds)` and `sortAssignments(mode)` in `useTeam` hook
- Sticky name column (CSS `position: sticky; left: 0`) — Excel-like frozen pane for horizontal scrolling
- Selected/focused allocation cells elevated to `z-20` to render outline above sticky columns (`z-10`)
- No data model changes — `project.assignments` is already an ordered array

### Sprint 14: Traffic-Light Dashboard + Refactoring — COMPLETE (v0.9.0; extended in v0.27.0 to four-state)
**Goal**: Three-state traffic-light status on dashboard project tiles, configurable thresholds, codebase refactoring. v0.27.0 extends to four-state (added Violet "Under Budget").

Delivered:
- `TrafficLightThresholds` and `TrafficLightStatus` types added to `domain.ts`
- `trafficLightThresholds` added to `Settings` interface. Defaults: `{ amberPercent: 5, redPercent: 15, violetPercent: 20 }` (v0.27.0 — was `{ amberPercent: 5, redPercent: 15 }` through v0.26.x)
- `TrafficLightStatus` is `'green' | 'amber' | 'red' | 'violet'` as of v0.27.0 — `'violet'` was added to mark projects more than `violetPercent` under budget. Boundary is exclusive: `vp === -violetPercent` is green; `vp < -violetPercent` is violet
- Pure `getTrafficLightStatus()` and `getTrafficLightDisplay()` functions in `lib/calc/trafficLight.ts`
- Data migration v0.7.0 adds `trafficLightThresholds` to settings with defaults; v0.13.0 (v0.27.0 release) backfills `violetPercent: 20` for any settings missing it (preserves user customizations to amber/red)
- `ThresholdSettings.tsx` — collapsible settings section for amber, red, and violet thresholds (violet added v0.27.0)
- `ProjectCard.tsx` — colored EAC value with status indicator dot and text label ("On Track" / "At Risk" / "Over Budget" / "Under Budget")
- `ProjectSummary.tsx` — traffic-light coloring on EAC in project detail page
- Consolidated 3 delete dialogs (`DeleteProjectDialog`, `DeleteReforecastDialog`, `DeleteAssignmentDialog`) into a single reusable `ConfirmDialog` component
- Extracted drag-to-reorder logic into generic `useDragReorder` hook (used by dashboard and allocation grid)
- Extracted collapsible section pattern into shared `CollapsibleSection` component (used by all Settings sections)
- Removed dashboard arrow-key reorder buttons (drag handles sufficient)
- Sticky sidebar navigation on desktop
- Deleted stale untracked files (`AddMemberForm.tsx`, `TeamTable.tsx`)
- 387 passing tests across 21 test files

### Sprint 15: Dependency Update — COMPLETE (v0.10.0)
**Goal**: Update all dependencies to latest stable versions for JFrog vulnerability scan compliance

Delivered:
- Updated react and react-dom from 19.2.3 to 19.2.4
- Updated @vitejs/plugin-react from 5.1.2 to 5.1.3
- Updated @types/node from ^20 (20.19.30) to ^24 (24.10.9) matching Node.js 24 LTS runtime
- Updated jsdom from ^27.4.0 (27.4.0) to ^28.0.0 (28.0.0)
- Cleaned up 5 extraneous native addon packages (@emnapi/*, @napi-rs/*, @tybys/*)
- npm audit: 0 vulnerabilities
- 387 passing tests across 21 test files (unchanged)

### Sprint 16: Dark Mode Toggle & Housekeeping — COMPLETE (v0.11.0)
**Goal**: Add user-facing dark mode toggle and clean up stale files

Delivered:
- Three-state theme toggle (Light / Dark / System) with sun/moon/monitor icons (moved to top bar in v0.18.8)
- `useTheme` hook manages theme state, persists to `msb:theme` localStorage key, toggles `.dark` class on `<html>`
- `ThemeToggle` component with `role="radiogroup"` for accessibility
- Blocking inline `<script>` in `<head>` prevents flash of wrong theme (FOIUC)
- Tailwind v4 class-based dark mode via `@custom-variant dark` directive (replaces media-query-based)
- CSS variables switched from `@media (prefers-color-scheme: dark)` to `:root.dark` selector
- System preference mode tracks OS changes in real time
- `suppressHydrationWarning` on `<html>` for SSR/client class mismatch
- Theme preference is UI-only — not part of `Settings`, `AppState`, or migrations
- `useTheme` returns `mounted` flag; returns `'system'` before mount to prevent SSR hydration mismatch on ThemeToggle buttons
- Deleted 4 stale duplicate files (macOS " 2" copies)
- Existing `useDarkMode` hook unchanged — its MutationObserver works with class-based approach
- US Federal Holidays bulk-add — checkboxes for 2026/2027/2028 (11 holidays/year, observed dates, duplicate detection)
- Allocation grid: one-click add member, Enter saves + cursor down with wrap-around
- Shared date formatters extracted to `format.ts`; shared chart colors extracted to `svg-utils.ts`
- Changelog data extracted to `changelogData.ts`
- Bug fixes: useDarkMode dark detection, RateTable key, reorderAssignments null safety, SettingsForm discount rate validation
- 437 passing tests across 24 test files

### Sprint 17: Security Hardening — COMPLETE (v0.12.0)
**Goal**: Implement security improvements from full codebase security review

Delivered:
- **Deep validation for imported JSON** (`validateAppState` in `validation.ts`) — validates nested structures (reforecasts, allocations, assignments, settings)
- **Type guards in migration functions** — `assertArray`/`assertObject` throw descriptive errors instead of silent data corruption
- **Runtime type validation on localStorage reads** — optional validator callbacks with lenient type guards (`isValidSettings`, `isValidProjectArray`, `isValidPoolMemberArray`)
- **Storage quota error detection** — `StorageQuotaError` class throws user-friendly error when localStorage is full
- **Text input length limits** — project names (150), member names (100), holiday names (100), role names (50)
- **Theme init script documented** — comment in layout.tsx references `STORAGE_KEYS.theme` constant
- New validation utility module: `src/lib/utils/validation.ts`
- 437 passing tests across 24 test files

### Sprint 18: Accessibility & UX Polish — COMPLETE (v0.13.0)
**Goal**: Replace browser-native dialogs with styled components, improve accessibility compliance

Delivered:
- **Replaced `window.confirm()` in HolidayTable** with styled `ConfirmDialog` — dark mode compatible, consistent UX
- **Replaced `alert()` and `confirm()` in DataPortability** with `AlertDialog` and `ConfirmDialog` — 6 browser dialogs → styled components
- **AlertDialog component** (`src/components/BaseDialog.tsx`) — informational dialog for error/success messages with single OK button
- **Unique ARIA IDs via `useId()`** — fixes `aria-labelledby` uniqueness violation in BaseDialog (WCAG 4.1.1)
- **`scope="col"` on all table headers** — 6 table components updated for screen reader compatibility (WCAG 1.3.1)
- 437 passing tests across 24 test files

### v0.15.1 UX Improvements — COMPLETE
**Goal**: Address usability feedback from hands-on usage

Delivered:
- **Duplicate team member warning** — `AddPoolMemberForm` checks for case-insensitive name matches and shows a confirmation dialog (Cancel / Add Anyway) before adding
- **$0/hour labor rates** — `RateTable` validation changed from `hourlyRate > 0` to `hourlyRate >= 0` for infrastructure roles used in resource planning
- **Alphabetically sorted allocation dropdown** — `AllocationGridAddRow` sorts pool members by name (case-insensitive) with "Name — Role" format
- **Tighter Team Pool layout** — `PoolMemberTable` constrained to `max-w-2xl` with reduced row padding (`py-1`) for better readability on large monitors
- 548 passing tests across 34 test files (unchanged)

### v0.15.2 Quick Reference Guide — COMPLETE
**Goal**: Add PDF quick reference guide download to About page

Delivered:
- **Quick Reference Guide section** on About page with download button linking to GitHub-hosted PDF
- PDF hosted on GitHub main branch (not bundled with Vercel deployment) — same pattern as GanttApp
- 548 passing tests across 34 test files (unchanged)

### v0.16.0 Firebase Cloud Storage — COMPLETE
**Goal**: Add optional Firebase cloud storage alongside existing localStorage persistence

Delivered:
- **Firebase Auth** — Google SSO and Microsoft SSO (work/school accounts only; personal Microsoft accounts are refused at the app registration) via `AuthProvider` context (`src/components/AuthProvider.tsx`)
- **Firestore Repository** — Full `Repository` interface implementation against Firestore (`src/lib/storage/firestoreRepo.ts`), monolithic project documents (~500KB, well under 1MB limit)
- **Delegating repo wrapper** — `repo.ts` transformed into a proxy that delegates to whichever implementation is active via `switchRepoImpl()`, zero hook refactoring needed
- **Real-time cloud sync** — `onSnapshot` listeners emit events on a lightweight pub/sub event bus (`cloudSyncBus.ts`); hooks subscribe and re-fetch from repo
- **Echo prevention** — skip `onSnapshot` callbacks where `hasPendingWrites === true`
- **Cloud Storage section in Settings** — Local/Cloud radio toggle, sign-in buttons, migration dialog with "Don't Upload" path, optional local data cleanup
- **Project sharing** — owners can add/remove members by email with role-based access (owner/editor/viewer); "Shared" badge on dashboard
- **`_teamSnapshot`** — embedded pool member names/roles in Firestore project docs for shared viewers who don't have those team members in their own pool
- **Fingerprinting adaptation** — Firebase UID used for `_originRef` and `_storageRef` in cloud mode
- **Debounced save hardening** — `cancel()` method added to `useDebouncedSave` hook
- **HMR-safe Firebase init** — `try initializeFirestore() / catch getFirestore()` with `memoryLocalCache()`
- **Data-loss guards** — empty cloud results never overwrite non-empty local data
- **Firestore security rules** — `myscrumbudget_projects`, `myscrumbudget_profiles`, `myscrumbudget_settings` with membership-based access control (the settings document is owner-only and carries each reader's per-project preferences since v0.42.0)
- **CSP headers** — Firebase domains in script-src, frame-src, connect-src via `next.config.ts`
- **Separate `createProject` vs `saveProject`** — only `createProject` sets owner/members; `saveProject` uses `merge:true`
- 13 bug prevention patterns from 4 completed SPERT suite migrations incorporated
- 568 passing tests across 38 test files

**New files:**
- `src/lib/firebase/config.ts` — Firebase initialization
- `src/lib/firebase/auth.ts` — Auth functions
- `src/lib/firebase/errors.ts` — Error message mapping
- `src/lib/firebase/cloudSyncBus.ts` — Pub/sub event bus
- `src/lib/firebase/sharing.ts` — Project sharing functions
- `src/lib/storage/firestoreRepo.ts` — Firestore Repository implementation
- `src/lib/storage/storageMode.ts` — Storage mode persistence
- `src/components/AuthProvider.tsx` — Auth React context
- `src/components/CloudSyncProvider.tsx` — Cloud sync wrapper
- `src/hooks/useCloudSync.ts` — onSnapshot listener management
- `src/features/settings/components/CloudStorageSection.tsx` — Cloud storage UI
- `src/features/projects/components/SharingSection.tsx` — Project sharing UI
- `firestore.rules` — Firestore security rules
- `firebase.json` — Firebase project config
  **(Both removed in v0.34.1, `f00530e`; this repo keeps no rules mirror — the canonical ruleset lives in `spert-landing-page` and is CI-deployed from there)**

### v0.16.1 Bug Fixes & Refactoring — COMPLETE
**Goal**: Fix cloud storage bugs found post-deployment, improve code organization and testability

Delivered:
- **Mode switch fix** — all local/cloud switch paths now reload the page to ensure hooks fetch from the correct data source and cloud sync listeners are properly established
- **ensureProfile fix** — `createdAt` no longer overwritten on every sign-in; only set on first profile creation
- **Shared Firestore collection constants** — `PROJECTS_COL`, `SETTINGS_COL`, `PROFILES_COL` extracted to `src/lib/firebase/collections.ts`, eliminating duplication across 4 files
- **Pure utility extraction** — `buildTeamSnapshot`, `stripUndefined`, `docToProject` moved from `firestoreRepo.ts` to `src/lib/storage/firestoreUtils.ts` for independent testability
- **useCloudSync cleanup** — removed dead `beforeunload` handler and unnecessary `initializedRef` guard
- **Static import fix** — `deleteField` moved from dynamic `await import()` to static import in `sharing.ts`
- 584 passing tests across 39 test files (+16 tests, +1 test file)

### v0.16.2 Security Audit — COMPLETE
**Goal**: Address security vulnerabilities identified through comprehensive audit

Delivered:
- **CSP hardened** — removed `unsafe-eval` from `script-src` directive in `next.config.ts`
- **Email validation** — added server-side email format regex check in `sharing.ts` before Firestore query
- **Email enumeration reduced** — sharing error message no longer reveals whether an email exists in the system
- **Dependency vulnerabilities patched** — minimatch (ReDoS), rollup (path traversal), ajv (ReDoS)
- 584 passing tests across 39 test files

### v0.16.3 Copyright Attribution & About Page — COMPLETE
**Goal**: Harden copyright attribution across all source files; update About page for cloud storage

Delivered:
- **Copyright headers** on all 134 source files (TS, TSX, CSS, MJS) with appropriate comment syntax per file type
- **LICENSE attribution block** at top — identifies William W. Davis, MSPM, PMP as original author with repository link
- **LICENSE Section 7 terms** — non-permissive additional restrictions per GPL v3 §7(b) for attribution and UI notice preservation
- **About page updated** — "Your Data & Privacy" section replaced with "Your Data & Storage" documenting Local Storage (default), Cloud Storage (optional), and Import & Export subsections, matching the pattern used across the SPERT suite
- 584 passing tests across 39 test files

### v0.17.0 Actuals Through Date (ETC Cutoff) — COMPLETE
**Goal**: Add per-reforecast "Actuals Through Date" so ETC excludes costs already covered by actuals, preventing double-counting in EAC

Delivered:
- **`actualsThroughDate?: string`** optional field added to `Reforecast` interface (YYYY-MM-DD format)
- **`getEtcStartDate()`** helper in `dates.ts` — computes cutoff + 1 calendar day (handles month/year boundaries)
- **`getMonthlyWorkHours()` enhanced** — optional 5th `etcStartDate` parameter acts as additional lower bound on effective start date; pre-cutoff months → 0 hours, cutoff month → partial, post-cutoff → unchanged
- **Burn rate adjustment** — `calculateProjectMetrics` uses cost-based active months (`months.filter(m => costMap.get(m) > 0)`) instead of allocation-based, naturally excluding pre-cutoff months *(superseded in v0.43.0 — the burn rate now spans the whole remaining forecast window, from the day after the cutoff)*
- **`createNewReforecast()`** copies `actualsThroughDate` from source when present
- **Validation** — optional `actualsThroughDate` format check in `validateReforecast()`
- **`updateActualsThroughDate`** callback in `useReforecast` hook — follows existing `updateReforecastDate` pattern; `undefined`/empty clears the field
- **ReforecastToolbar** — date picker with "Actuals Through" label + clear (×) button; also added "Date" label to existing reforecast date input
- Charts, cost table, and all derived metrics automatically reflect adjusted costs (no chart component changes needed)
- No data migration needed — `undefined` = no cutoff = identical to prior behavior; DATA_VERSION stays at 0.7.0
- 604 passing tests across 39 test files (+20 new tests)

### Sprint 21: Maintenance & Refactoring (v0.18.1)

**Refactoring:**
- Extracted keyboard navigation from `AllocationGrid.tsx` into dedicated `useGridKeyboard` hook (`src/features/reforecast/hooks/useGridKeyboard.ts`) — reduces orchestrator from 476 to 378 LOC
- Moved `sanitizeCurrency` pure function from `useReforecast` hook body to shared `format.ts` module
- Replaced TypeScript non-null assertion (`onMemberAdd!`) with conditional rendering in `AllocationGrid.tsx`

**Dependencies:**
- Updated `@vitejs/plugin-react` 5.1.3 → 5.1.4 (patch)
- Updated `@types/react` 19.2.10 → 19.2.14, `@types/node` 24.10.9 → 24.12.0 (patches)

**Testing:**
- 626 passing tests across 40 test files (+22 new tests, +1 test file)
- New `useGridKeyboard` hook tests (17 tests)
- New `sanitizeCurrency` tests in format.test.ts (5 tests)

### Sprint 22: Security Audit (v0.18.2)

**Security hardening:**
- Added 10 MB file size limit on JSON import (`DataPortability.tsx`) to prevent memory exhaustion DoS
- Replaced `isNaN()` with `Number.isFinite()` in `RateTable`, `ThresholdSettings`, and `AllocationGrid` to reject Infinity values
- Added `min={0}` HTML constraint on `RateTable` number inputs for browser-level enforcement
- Added `maxLength={100}` on `PoolMemberTable` edit name input for consistency with add form
- Strengthened `isValidDateString()` in `validation.ts` to reject semantically invalid dates (e.g. `9999-99-99`, `2026-02-30`)
- Added `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, and `Permissions-Policy` security headers to `next.config.ts`

**Audit results:**
- 0 npm vulnerabilities, 0 XSS vectors, 0 critical findings
- CSP already configured; no eval/innerHTML/document.write usage
- Firebase auth and Firestore rules verified secure

### Sprint 23: Node 22 LTS Deployment Pinning (v0.18.3)

**Infrastructure:**
- Added `engines: { "node": ">=22" }` to `package.json` for deployment readiness before Node 20 EOL (April 30, 2026)
- Created `.nvmrc` with `22` for consistent local/CI Node version resolution
- Aligned `@types/node` from `^24` to `^22` to match deployment target
- Vercel Node.js version set to 22.x in project settings

### Sprint 24: First-Run Banner Text Revision (v0.18.4)

**UX:**
- Revised first-run notification wording to clarify that using the app implies agreement to Terms of Service and Privacy Policy
- Cloud Storage opt-in language now specifies explicit confirmation is required only for cloud features

### Sprint 25: Legal Constants & Branding Update (v0.18.5)

**Maintenance:**
- Updated TOS/Privacy version strings to `03-31-2026`
- Migrated canonical legal document URLs from `spert-landing.vercel.app` to `spertsuite.com`
- Updated consent UI brand references from "Statistical PERT® suite of apps" to "SPERT® Suite web apps" in `FirstRunBanner` and `TosConsentModal`

### Sprint 26: Export All Projects Button & localStorage Warning Banner (v0.18.6)

**Features:**
- Added "Export All Projects" button to Dashboard header alongside "New Project"
- Uses same `repo.exportAll()` + Blob download pattern as Settings Data Portability
- Secondary/outline button style consistent with existing UI patterns
- Disabled when no projects exist
- Added `LocalStorageWarningBanner` — amber caution banner shown on every app load when storage mode is local, session-dismissable via "Got it" button
- Added Notifications section in Settings with checkbox to permanently suppress the localStorage warning banner (`msb:suppressLocalStorageWarning` localStorage key)

### Sprint 27: Top Bar — Storage Status & Theme Toggle (v0.18.8)

**UX:**
- Added persistent `TopBar` to the global layout — appears on every page, right-aligned in the main content area
- `StorageStatusPill`: three-state indicator — "Local only" + "Sign in" link (signed-out), avatar + first name + lock icon (signed-in, local mode), avatar + first name + cloud icon (signed-in, cloud mode). As of v0.21.0 every state opens the Cloud Storage modal via a shared `onOpen` prop instead of navigating to `/settings`
- Mode is re-read on every client-side navigation via `usePathname()` so Settings changes reflect immediately
- Moved `ThemeToggle` from sidebar bottom to `TopBar` for consistency with other SPERT Suite apps

**New Files:**
- `src/components/StorageStatusPill.tsx` — storage/auth status pill using `useAuth()` + `getStorageMode()`
- `src/components/TopBar.tsx` — right-aligned bar housing `ThemeToggle` and `StorageStatusPill`

### Sprint 29: Bulk Project Invitations (v0.28.0) — COMPLETE (behind feature flag)

**Goal:** Add the cross-app invitation system used by the rest of the SPERT Suite — owners can invite collaborators by email; new users land on a `?invite=` URL, sign in, and are auto-claimed into the project. Behind `INVITATIONS_ENABLED` flag (default `false`); flips to `true` in PR 3 of the three-PR ship-gate pattern (Lesson 23).

**Data model — new collections in the shared `spert-suite` Firebase project:**
- **`spertsuite_profiles/{uid}`** — cross-app profile mirror. One doc per signed-in user across all SPERT apps. Fields: `displayName` (normalized via `normalizeDisplayName`), `email` (lowercased), `photoURL` (or `null`), `updatedAt` (`serverTimestamp()`). Doc ID is the uid — no `uid` field in the body. Read by uid, for display names and emails (`getProjectMembers`' fallback in `sharing.ts`). Rules: `get` requires auth; list queries are refused; a doc's `email` must be the signed-in account's own; `write` restricted to the doc's owner. *(Corrected v0.47.5. At v0.28.0 `sendInvitationEmail` read this collection to map an invitee email to a uid for the auto-add path, and the rules allowed `list` with `limit ≤ 1` for that lookup. Since landing v2.6.3 (SH-1) the function finds invitees through Firebase Auth (`getUserByEmail`) instead; list queries have been refused since SH-2 (landing v2.15.12), and the email has been bound to the signer since A-03 (landing v2.15.13).)*
- **`spertsuite_invitations/{tokenId}`** — pending invitations. Fields include `inviterUid`, `appId`, `modelId`, `inviteeEmail`, `role`, `status` (`pending` / `accepted` / `revoked` / `expired`), `createdAt`, `expiresAt`, `emailSendCount`. `listPendingInvites` queries on `(inviterUid, modelId)` — NOT `(appId, modelId)`; no such index exists.
- **`spertsuite_rate_limits`, `spertsuite_notification_throttle`** — server-only counters for the 25/day send cap and the 24h "you were added" notification throttle keyed by `{recipientUid}_{modelId}`.

**Auth flow changes (flag-independent — ship in all v0.28.0 builds):**
- `AuthProvider.onAuthStateChanged` now fires four operations on every auth resolution: `setLoading(false)` first, then a serialized IIFE (`await writeSpertsuiteProfile(user); claimPendingInvitationsAndNotify(user);`), then parallel `void writeMyscrumbudgetProfile(user)` and `recordTosAcceptance(user).catch(()=>{})`, finally `setUser(user)`. The serialized branch ensures the cross-app profile is populated before the claim CF runs (defense in depth — Step 0h confirmed the CF doesn't currently read `spertsuite_profiles` for the caller, but we keep the order).
- `setLoading(false)` first / `setUser(user)` last invariant ensures effects with deps `[user]` or `[loading]` see a clean resolved state in a single React batch (was inverted in 0.27.x).
- `ensureProfile` removed from `auth.ts`; replaced by `writeMyscrumbudgetProfile` in the new `profileWrites.ts` module. Body preserved verbatim per Step 0l audit (no normalization, `""` email fallback, conditional `createdAt`).
- `useSignInWithTosGate` hook deduplicates the `pendingProvider` / `showTosModal` / `handleSignIn` / `handleTosAccepted` pattern previously inlined in `CloudStorageSection.tsx` and `CloudStorageModal.tsx`. Both consumers now consume the hook. Behavior identical: `auth/popup-closed-by-user` and `auth/cancelled-popup-request` silent-return; `auth/popup-blocked` surfaces an inline message; everything else flows through `sanitizeFirebaseError`.

**Bulk invitations (gated by `INVITATIONS_ENABLED`):**
- `?invite=<token>` URL flow: a module-level `captureInviteTokenFromUrl()` runs synchronously at `useInvitationLanding` import time — required because `MigrationGuard` returns `null` while migrating, blocking `InvitationBanner` from mounting before `useSearchParams` could fire. The token is moved to `sessionStorage['msb:invite-session']` and the URL is stripped via `replaceState` (preserving other query params and the fragment). The function is exported with an optional `enabled` parameter for testability without ES module mocking.
- `useInvitationLanding` state machine: `idle → pre_auth → claiming → claimed | failed`. Initial state is computed in the `useState` initializer (avoids `react-hooks/set-state-in-effect`). Effect 2 (one-shot `flipAttemptedRef`) auto-flips local→cloud storage when SESSION_KEY is present, the user is signed in, and `localProjectCount === 0`. Effect 3 transitions `pre_auth → claiming` when the user becomes non-null. Effect 4 starts a 30s grace timer that, on expiry, removes SESSION_KEY and transitions to `'failed'` (no reload-banner-loop). Effect 5 listens for `spert:models-changed` window events; SESSION_KEY + payload gates (Lesson 27) precede the MSB-only `appId` filter; on success, SESSION_KEY is consumed and the banner shows the claimed model name(s).
- `claimPendingInvitationsAndNotify` (called fire-and-forget by AuthProvider): silent-returns if `INVITATIONS_ENABLED` is false, `emailVerified` is false (Microsoft personal accounts), or `db`/`functions` are null; otherwise calls the `claimPendingInvitations` callable and dispatches `spert:models-changed` with the full cross-app `claimed[]` array. Each app's banner filters to its own `appId` for display, so a Forecaster claim does not surface in the MSB banner — but the claim still occurs server-side.
- `InvitationBanner` (`src/components/InvitationBanner.tsx`): centered card (`max-w-lg mx-auto`), `role="status"` on the container, `aria-live="polite"` scoped to a hidden `.sr-only` span so state transitions announce without re-reading the entire card. `<Suspense fallback={null}>` boundary kept defensively — IIFE-based capture replaced `useSearchParams` so the boundary is not strictly required, but a future re-introduction would break the App Router build without it (Lesson 14).
- `BulkSharingSection` replaces `SharingSection` when the flag is on. `SharingSection` is preserved unchanged as the rollback path (Lesson 23). Owner gate uses an `OwnerStatus` state machine (`loading | owner | not-owner | error`); the `error` branch renders a visible "Couldn't load… refresh to try again" message inside the `CollapsibleSection` wrapper instead of silently disappearing the section. Bulk textarea (`name="bulkInviteEmails"` — distinct from the legacy `shareInviteEmail` for code-review distinguishability) accepts emails separated by whitespace, commas, or semicolons; `parseBulkEmails` partitions valid/invalid (Lesson 42); the textarea is cleared only when at least one email succeeded (Lesson 43). Pending invitations list shows email, role, `(N/5)` resend counter, Resend (disabled at cap), and Revoke (with `ConfirmDialog`).
- `removeCollaborator` (`src/lib/firebase/invitations.ts`): three-guard `runTransaction` (Lesson 50). Guard 1 (self-removal pre-check) fires before the transaction; Guard 2 (caller-must-be-owner) and Guard 3 (target-must-not-be-owner) fire inside the transaction read. First use of `runTransaction` in MSB.
- `mapInvitationError(err, context)`: same error code (e.g., `functions/failed-precondition`) produces different user-facing messages for `'send'` vs `'resend'` vs `'revoke'` contexts (Lesson 13). Tests assert this regression.

**Performance:**
- `getProjectMembers` parallelized via `Promise.allSettled` — wall-time scales O(1) round-trips instead of O(N). A rejected per-uid lookup is logged and the member is still surfaced with empty `displayName`/`email` (matches prior per-uid try/catch fallback). Existing `SharingSection` benefits immediately; `BulkSharingSection` inherits.

**Security:**
- CSP `connect-src` expanded to include `https://*.run.app`. Firebase Functions v2 callables resolve to either `*.cloudfunctions.net` or `*.run.app`. Slated for narrowing to a more specific pattern (likely `*.uc.a.run.app`) before the flag flips.
- `spertsuite_profiles` rules already in place from prior SPERT app ports — `list` constrained to `limit ≤ 1` per Lesson 38 (prevents bulk enumeration). *(Corrected v0.47.5: true at v0.28.0, no longer. List queries on `spertsuite_profiles` have been refused since SH-2 (landing v2.15.12), invitees have been found through Firebase Auth rather than this collection since SH-1 (landing v2.6.3), and a profile's `email` has been bound to the signed-in account since A-03 (landing v2.15.13).)*

**Three-PR ship-gate pattern (Lesson 23):**
- PR 1 (this PR): all client code lands behind the flag; auth-system changes (profile dual-write, callback order, `useSignInWithTosGate`) ship for all users regardless of flag state.
- PR 2: `myscrumbudget` registered in the four maps in the Landing Page repo's `invitationMailer.tsx` (`SUPPORTED_APP_IDS`, `APP_NAMES_BY_APP_ID`, `ALLOWED_ORIGINS_BY_APP_ID`, `FALLBACK_BASE_BY_APP_ID`). CF deploy gated on PR merge SHA.
- PR 3: single-line `INVITATIONS_ENABLED = true` flip + one-line CHANGELOG amendment. No version bump; no auto-merge.

**New files:**
- `src/lib/featureFlags.ts` — `INVITATIONS_ENABLED` flag.
- `src/lib/firebase/invitation-types.ts` — `PendingInvite`, `SendInvitationEmailResult` (added/invited are plain string arrays), `ClaimPendingInvitationsResult`, `RevokeInviteResult`, `ResendInviteResult`, `InviteResultChip` discriminated union.
- `src/lib/firebase/profileWrites.ts` — `writeSpertsuiteProfile`, `writeMyscrumbudgetProfile`.
- `src/lib/firebase/claimPendingInvitations.ts` — fire-and-forget claim caller.
- `src/lib/firebase/invitations.ts` — `listPendingInvites`, `removeCollaborator`, `callSendInvitationEmail`, `callRevokeInvite`, `callResendInvite`, `mapInvitationError`.
- `src/lib/storage/cloudFlipHelpers.ts` — `setHasUploaded`, `getHasUploaded` (extracted from CloudStorage* components).
- `src/lib/utils/parseBulkEmails.ts` — splits/validates bulk email input.
- `src/hooks/useSignInWithTosGate.ts`, `src/hooks/useInvitationLanding.ts`.
- `src/components/InvitationBanner.tsx`.
- `src/features/projects/components/BulkSharingSection.tsx`.

**Modified:**
- `src/lib/firebase/config.ts` — exports `app` and `functions` (us-central1) alongside `db` and `auth`.
- `src/lib/firebase/auth.ts` — `ensureProfile` removed; profile writes moved to `profileWrites.ts` invoked by `AuthProvider`.
- `src/components/AuthProvider.tsx` — canonical callback shape with serialized claim and parallel `myscrumbudget_profiles` write; `setLoading(false)` first / `setUser` last.
- `src/components/CloudStorageModal.tsx`, `src/features/settings/components/CloudStorageSection.tsx` — consume `useSignInWithTosGate` and `setHasUploaded` from `cloudFlipHelpers.ts`.
- `src/lib/firebase/sharing.ts` — `getProjectMembers` parallelized via `Promise.allSettled`.
- `next.config.ts` — `connect-src` adds `https://*.run.app`.
- `src/app/layout.tsx` — `InvitationBanner` mounted inside `ToastProvider`, gated by `INVITATIONS_ENABLED`.
- `src/app/projects/[id]/page.tsx` — flag-conditional render of `BulkSharingSection` vs legacy `SharingSection`.
- `src/lib/constants.ts`, `package.json`, `package-lock.json` — version bumped to 0.28.0.

**Tests:** 899 passing across 58 test files (was 863 across 53). New test files: `parseBulkEmails.test.ts`, `invitations.test.ts`, `profileWrites.test.ts`, `claimPendingInvitations.test.ts`, `useInvitationLanding.test.ts`.

---

### Sprint 28: Cloud Storage Modal (v0.21.0)

**UX:**
- Introduced a lightweight centered-overlay `CloudStorageModal` opened by any click on the auth chip. Replaces the pattern of navigating to `/settings#cloud-storage` for sign-in or storage-mode changes. Settings retains its Cloud Storage section as a secondary access path
- Modal has three rendered variants driven by `isSignedIn × storageMode`: signed-out (primary-blue Google + Microsoft sign-in buttons with full-color brand logos, Cloud radio disabled), signed-in-local (identity card + enabled Cloud radio + "Keep using local storage" explicit-dismiss button), signed-in-cloud (identity card + Local radio that triggers switch-to-local confirmation). The fourth combination (signed-out + cloud) is structurally impossible — sign-out cascades mode→local via `performSignOutCleanup`
- Full "Last, First MI" → "First MI Last" display-name normalization applied to the identity card via new `normalizeDisplayName()` utility, sibling to `getFirstName()`
- Export Attribution and the Notifications toggle are rendered inside the modal AND on the Settings page via a shared `LocalStorageWarningToggle` component, so the two surfaces stay in lock-step
- `StorageStatusPill` lost its popover menus — every click routes through the shared `onOpen` prop to open the modal. Mode is now derived during render (reactive to `usePathname()` + `useAuth()` re-renders) rather than via `useEffect(setMode)`, eliminating a `react-hooks/set-state-in-effect` pattern

**New Files:**
- `src/components/CloudStorageModal.tsx` — the modal. Consumes `useAuth`, `useToast`, and the migration state machine (confirm-upload, cleanup, switch-to-local) ported from `CloudStorageSection`
- `src/components/icons/GoogleLogo.tsx`, `src/components/icons/MicrosoftLogo.tsx` — inline full-color brand SVG marks
- `src/features/settings/components/LocalStorageWarningToggle.tsx` — shared "Warn me on startup when using local storage" checkbox

**Modified:**
- `src/lib/utils/getFirstName.ts` — added `normalizeDisplayName()` export (+9 unit tests)
- `src/components/StorageStatusPill.tsx` — accepts `onOpen: () => void`; popovers and sign-out handler removed
- `src/components/TopBar.tsx` — owns modal state (`cloudModalOpen` `useState`), conditionally renders `<CloudStorageModal>`
- `src/app/settings/page.tsx` — Notifications section now delegates to `<LocalStorageWarningToggle />`

---

## Part 8: TypeScript Calculation Functions

### Core Calculation Module (`lib/calc/`)

```typescript
// lib/calc/costs.ts

import type { Settings, TeamMember, MonthlyAllocation } from '@/types/domain';

// Pre-aggregated allocation lookup for performance
type AllocationMap = Map<string, Map<string, number>>; // month -> memberId -> allocation

/**
 * Build allocation map for O(1) lookups
 */
export function buildAllocationMap(allocations: MonthlyAllocation[]): AllocationMap {
  const map = new Map<string, Map<string, number>>();
  
  for (const alloc of allocations) {
    if (!map.has(alloc.month)) {
      map.set(alloc.month, new Map());
    }
    map.get(alloc.month)!.set(alloc.memberId, alloc.allocation);
  }
  
  return map;
}

/**
 * Get hourly rate for a team member based on their role
 */
export function getHourlyRate(
  role: string, 
  settings: Settings
): number {
  const rate = settings.laborRates.find(r => r.role === role);
  return rate?.hourlyRate ?? 0;
}

/**
 * Calculate monthly cost for a single team member
 * Productivity factor reduces effective cost proportionally
 */
export function calculateMemberMonthlyCost(
  allocation: number,
  hourlyRate: number,
  hoursPerMonth: number,
  productivityFactor: number = 1
): number {
  return hourlyRate * hoursPerMonth * allocation * productivityFactor;
}

/**
 * Calculate monthly hours for a single team member
 * Productivity factor reduces effective hours (e.g., holidays, reduced availability)
 */
export function calculateMemberMonthlyHours(
  allocation: number,
  hoursPerMonth: number,
  productivityFactor: number = 1
): number {
  return hoursPerMonth * allocation * productivityFactor;
}

/**
 * Calculate total monthly cost for all team members
 */
export function calculateTotalMonthlyCost(
  month: string,
  allocationMap: AllocationMap,
  teamMembers: TeamMember[],
  settings: Settings,
  productivityFactor: number = 1
): number {
  const monthAllocations = allocationMap.get(month);
  if (!monthAllocations) return 0;

  let total = 0;
  for (const member of teamMembers) {
    const allocation = monthAllocations.get(member.id) ?? 0;
    if (allocation > 0) {
      const rate = getHourlyRate(member.role, settings);
      total += calculateMemberMonthlyCost(
        allocation,
        rate,
        settings.hoursPerMonth,
        productivityFactor
      );
    }
  }
  return total;
}

/**
 * Calculate total monthly hours for all team members
 */
export function calculateTotalMonthlyHours(
  month: string,
  allocationMap: AllocationMap,
  settings: Settings,
  productivityFactor: number = 1
): number {
  const monthAllocations = allocationMap.get(month);
  if (!monthAllocations) return 0;

  let total = 0;
  for (const [, allocation] of monthAllocations) {
    total += calculateMemberMonthlyHours(
      allocation,
      settings.hoursPerMonth,
      productivityFactor
    );
  }
  return total;
}
```

```typescript
// lib/calc/metrics.ts

import type { MonthlyCalculation, MonthlyAllocation } from '@/types/domain';

/**
 * Calculate Estimate to Complete (ETC)
 * Sum of all forecasted future costs
 */
export function calculateETC(monthlyCosts: number[]): number {
  return monthlyCosts.reduce((sum, cost) => sum + cost, 0);
}

/**
 * Calculate Estimate at Completion (EAC)
 * EAC = Actual Cost + ETC
 */
export function calculateEAC(actualCost: number, etc: number): number {
  return actualCost + etc;
}

/**
 * Calculate variance from baseline
 * Negative = under budget, Positive = over budget
 */
export function calculateVariance(eac: number, baseline: number): number {
  return eac - baseline;
}

/**
 * Calculate variance percentage
 */
export function calculateVariancePercent(
  eac: number, 
  baseline: number
): number {
  if (baseline === 0) return 0;
  return ((eac - baseline) / baseline) * 100;
}

/**
 * Calculate Budget Performance Ratio
 * 
 * Ratio of baseline budget to current forecast (EAC).
 * - > 1.0 = forecasting under budget
 * - = 1.0 = on budget  
 * - < 1.0 = forecasting over budget
 * 
 * NOTE: This is NOT the same as EVM Cost Performance Index (CPI = EV/AC).
 * This tool does not track earned value. This ratio compares the original
 * budget to the current estimate at completion.
 */
export function calculateBudgetPerformanceRatio(
  baselineBudget: number, 
  eac: number
): number {
  if (eac === 0) return 0;
  return baselineBudget / eac;
}

/**
 * Calculate weekly burn rate
 * burnRate = ETC / weeks_in_forecast_period
 * 
 * Matches Excel: uses last month with allocations, not project end date
 */
export function calculateWeeklyBurnRate(
  etc: number,
  startDate: Date,
  activeMonths: string[]
): number {
  if (activeMonths.length === 0 || etc === 0) return 0;
  
  // Find the last active month
  const sortedMonths = [...activeMonths].sort();
  const lastActiveMonth = sortedMonths[sortedMonths.length - 1];
  
  // Get last day of that month
  const [year, month] = lastActiveMonth.split('-').map(Number);
  const endDate = new Date(year, month, 0); // Day 0 of next month = last day of this month
  
  // Calculate weeks
  const msPerDay = 24 * 60 * 60 * 1000;
  const days = Math.round((endDate.getTime() - startDate.getTime()) / msPerDay);
  const weeks = Math.max(1, Math.round(days / 7));
  
  return etc / weeks;
}

/**
 * Extract active months (months with any allocation > 0)
 */
export function getActiveMonths(allocations: MonthlyAllocation[]): string[] {
  const monthsWithAllocation = new Set<string>();
  
  for (const alloc of allocations) {
    if (alloc.allocation > 0) {
      monthsWithAllocation.add(alloc.month);
    }
  }
  
  return Array.from(monthsWithAllocation);
}

/**
 * Generate monthly calculations with cumulative totals
 */
export function generateMonthlyCalculations(
  months: string[],
  monthlyCosts: Map<string, number>,
  monthlyHours: Map<string, number>
): MonthlyCalculation[] {
  let cumulativeCost = 0;
  let cumulativeHours = 0;

  return months.map(month => {
    const cost = monthlyCosts.get(month) ?? 0;
    const hours = monthlyHours.get(month) ?? 0;
    cumulativeCost += cost;
    cumulativeHours += hours;

    return {
      month,
      cost,
      hours,
      cumulativeCost,
      cumulativeHours
    };
  });
}
```

```typescript
// lib/calc/npv.ts

/**
 * Calculate Net Present Value of monthly cash flows
 * 
 * @param annualDiscountRate - Annual rate (e.g., 0.03 for 3%)
 * @param monthlyCashFlows - Array of monthly cash flows
 * 
 * Note: Converts annual rate to monthly internally (annual / 12).
 * This diverges from the original spreadsheet which passes the rate
 * directly to Excel's NPV function.
 */
export function calculateNPV(
  annualDiscountRate: number,
  monthlyCashFlows: number[]
): number {
  const monthlyRate = annualDiscountRate / 12;

  return monthlyCashFlows.reduce((npv, cashFlow, index) => {
    const period = index + 1;
    return npv + cashFlow / Math.pow(1 + monthlyRate, period);
  }, 0);
}
```

```typescript
// lib/calc/productivity.ts

import type { ProductivityWindow } from '@/types/domain';

/**
 * Calculate productivity factor for a given month
 * based on overlapping productivity windows.
 * 
 * Returns the minimum factor if multiple windows overlap.
 * Returns 1 (full productivity) if no windows apply.
 */
export function getProductivityFactor(
  month: string,
  windows: ProductivityWindow[]
): number {
  if (windows.length === 0) return 1;

  const monthStart = new Date(month + '-01');
  const monthEnd = new Date(monthStart);
  monthEnd.setMonth(monthEnd.getMonth() + 1);
  monthEnd.setDate(monthEnd.getDate() - 1);

  // Find overlapping windows
  const overlapping = windows.filter(w => {
    const windowStart = new Date(w.startDate);
    const windowEnd = new Date(w.endDate);
    return windowStart <= monthEnd && windowEnd >= monthStart;
  });

  if (overlapping.length === 0) return 1;

  // Use minimum factor if multiple windows overlap
  return Math.min(...overlapping.map(w => w.factor));
}
```

---

## Part 9: Repository Interface

```typescript
// lib/storage/repository.ts

import type { Settings, PoolMember, Project, AppState } from '@/types/domain';

export interface Repository {
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;

  getTeamPool(): Promise<PoolMember[]>;
  saveTeamPool(pool: PoolMember[]): Promise<void>;

  getProjects(): Promise<Project[]>;
  // v0.47.7: the same list read, plus each project's owner FIELD and the
  // reader's role, keyed by id and returned BESIDE the projects (never on a
  // Project, so exportAll's output is unchanged). Gates the tile's Leave.
  getProjectsWithOwners(): Promise<{ projects: Project[]; ownership: ProjectOwnership }>;
  getProject(id: string): Promise<Project | null>;
  saveProject(project: Project): Promise<void>;
  deleteProject(id: string): Promise<void>;

  exportAll(): Promise<AppState>;
  importAll(state: AppState): Promise<void>;

  clear(): Promise<void>;
  getVersion(): Promise<string>;
  migrateIfNeeded(): Promise<void>;
}
```

```typescript
// components/RepositoryProvider.tsx — the ACTIVE repository is derived state
//
// v0.37.0 replaced a module-global singleton (lib/storage/repo.ts, now deleted)
// with a provider that derives the implementation from (storage mode, user).
// The global was initialised to localStorage on every module load and mutated
// only from user-action handlers, so a cloud-mode page load silently read and
// wrote localStorage. Consumers call useRepository() instead of importing a
// module-level `repo`.

const repository = useMemo<Repository>(
  () => (mode === 'cloud' && uid
    ? createFirestoreRepository(uid)
    : createLocalStorageRepository()),
  [mode, uid],
);
```

The localStorage implementation (`localStorage.ts`) uses `STORAGE_KEYS` from `types/storage.ts` and handles team pool via `getTeamPool()`/`saveTeamPool()`. The `exportAll()`/`importAll()` methods include `teamPool` in the `AppState` round-trip.

```typescript
// lib/storage/migrations.ts — current data version is 0.7.0

export const DATA_VERSION = '0.7.0';

// Migration chain: v1.0.0 → v0.1.0 → v0.2.0 → v0.3.0 → v0.4.0 → v0.5.0 → v0.6.0 → v0.7.0
// v0.1.0: Extracts teamMembers from projects into global teamPool, rewrites to assignments
// v0.2.0: (structural migration)
// v0.3.0: Strips deprecated hoursPerMonth from settings
// v0.4.0: Moves actualCost from Project into each Reforecast; creates Baseline for projects without reforecasts
// v0.5.0: Moves baselineBudget from Project into each Reforecast; adds reforecastDate (derived from createdAt)
// v0.6.0: Adds holidays array to settings (empty default)
// v0.7.0: Adds trafficLightThresholds to settings (default: amber 5%, red 15%)
// v0.13.0: Adds violetPercent to trafficLightThresholds (default: 20%) for "Under Budget" status
```

---

## Part 10: Testing Strategy

### Unit Tests
Standard unit tests for individual functions in `lib/calc/`.

### Golden-File Spreadsheet Parity Tests
Critical tests that verify our calculations match the original Excel file exactly.

```typescript
// lib/calc/__tests__/spreadsheet-parity.test.ts

import { describe, it, expect } from 'vitest';
import {
  calculateMemberMonthlyCost,
  calculateMemberMonthlyHours,
} from '../costs';
import { calculateETC, calculateEAC, calculateWeeklyBurnRate } from '../metrics';

/**
 * Golden file test: values extracted directly from MyScrumBudget_1.5.xlsx
 * 
 * If these tests fail, either:
 * 1. Our implementation diverged from spreadsheet logic
 * 2. We intentionally changed behavior (update the test + document why)
 */
describe('Spreadsheet Parity', () => {
  // Fixture: exact data from MyScrumBudget_1.5.xlsx
  const SPREADSHEET = {
    settings: {
      hoursPerMonth: 160,
      discountRateAnnual: 0.03,
      laborRates: [
        { role: 'BA', hourlyRate: 75 },
        { role: 'IT-SoftEng', hourlyRate: 100 },
        { role: 'IT-Security', hourlyRate: 90 },
        { role: 'IT-DevOps', hourlyRate: 80 },
        { role: 'Manager', hourlyRate: 150 },
        { role: 'PMO', hourlyRate: 120 },
      ],
    },
    project: {
      startDate: new Date('2026-06-15'),
      actualCost: 200000,
    },
    aaliyah: {
      role: 'BA',
      allocations: [0.25, 0.5, 0.5, 0.5, 0.5, 0.5, 0.25, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.25],
    },
    expected: {
      aaliyahMonth1Cost: 3000,        // 75 * 160 * 0.25
      aaliyahMonth1Hours: 40,          // 160 * 0.25
      totalMonth1Cost: 34752,          // Row 109, Col D (×1000 in display)
      etc: 856656,                     // Cell K3
      eac: 1056656,                    // Cell K4
      weeklyBurnRate: 14043.54,        // Cell P2 (approx)
    },
  };

  describe('Individual Cost Calculations', () => {
    it('calculates Aaliyah month 1 cost correctly', () => {
      const cost = calculateMemberMonthlyCost(0.25, 75, 160, 1);
      expect(cost).toBe(SPREADSHEET.expected.aaliyahMonth1Cost);
    });

    it('calculates Aaliyah month 1 hours correctly', () => {
      const hours = calculateMemberMonthlyHours(0.25, 160, 1);
      expect(hours).toBe(SPREADSHEET.expected.aaliyahMonth1Hours);
    });
  });

  describe('Aggregate Calculations', () => {
    it('calculates EAC correctly', () => {
      const eac = calculateEAC(
        SPREADSHEET.project.actualCost,
        SPREADSHEET.expected.etc
      );
      expect(eac).toBe(SPREADSHEET.expected.eac);
    });
  });

  describe('Burn Rate', () => {
    it('calculates weekly burn rate matching spreadsheet', () => {
      const activeMonths = [
        '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11',
        '2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05',
        '2027-06', '2027-07'
      ];
      
      const burnRate = calculateWeeklyBurnRate(
        SPREADSHEET.expected.etc,
        SPREADSHEET.project.startDate,
        activeMonths
      );
      
      expect(burnRate).toBeCloseTo(SPREADSHEET.expected.weeklyBurnRate, 0);
    });
  });
});
```

---

## Part 11: Key UI Components (Sketched)

### MonthGrid Component
```tsx
// components/ui/MonthGrid.tsx
// Spreadsheet-like grid for monthly allocations

interface MonthGridProps {
  months: string[];
  teamMembers: TeamMember[];
  allocations: AllocationMap;
  onAllocationChange: (memberId: string, month: string, value: number) => void;
  readonly?: boolean;
}

// Features:
// - Sticky row headers (team member names)
// - Sticky column headers (month labels)
// - Tab navigation between cells
// - Percentage input validation (0-100)
// - Color coding by allocation level
```

### ForecastMetricsPanel Component
```tsx
// features/reforecast/components/ForecastMetricsPanel.tsx
// Display calculated project metrics

interface ForecastMetricsPanelProps {
  metrics: ProjectMetrics;
  baseline: number;
}

// Displays:
// - ETC, EAC in currency format
// - Variance with color (red if over, green if under)
// - Budget Ratio with status indicator
// - Weekly burn rate
// - Total hours
```

### CostChart Component  
```tsx
// features/reforecast/components/CostChart.tsx
// SVG-based cost visualization

interface CostChartProps {
  monthlyData: MonthlyCalculation[];
  baseline?: number;
}

// Features:
// - Stacked bar chart for monthly costs
// - Line overlay for cumulative cost
// - Baseline reference line
// - Hover tooltips
// - Responsive sizing
```

---

## Part 12: Future Extension Seams

### XLSX Timecard Import
The architecture supports adding project alias mapping for flexible import:

```typescript
// Future addition to Settings
interface Settings {
  // ... existing fields ...
  
  // Maps timecard project names to internal project IDs
  timecardProjectAliases?: Record<string, string>;
}
```

### Database Backend
The Repository interface allows swapping LocalStorage for any backend:

```typescript
// Future: lib/storage/apiRepository.ts
export function createApiRepository(baseUrl: string): Repository {
  // Same interface, HTTP calls instead of localStorage
}
```

### IndexedDB
For larger datasets while remaining client-side:

```typescript
// Future: lib/storage/indexedDbRepository.ts
export function createIndexedDbRepository(): Repository {
  // Same interface, IndexedDB instead of localStorage
}
```

---

## Part 13: Workspace Reconciliation Tokens (v0.14.0)

Exports include metadata for cross-session data provenance tracking and localStorage hydration recovery.

### Storage Keys

| Key | Format | Purpose |
|-----|--------|---------|
| `msb-workspace-id` | UUID v4 | Stable per-browser workspace binding (persists across `clear()`) |
| `msb:originRef` | UUID v4 | Origin workspace token — set on first structural operation |
| `msb:changeLog` | JSON array | Structural operation log for export pipeline diagnostics |
| `msb:exportAttribution` | JSON object | User-entered name and identifier for export traceability |

### Export Envelope Fields

| Field | Source | Persisted in state? |
|-------|--------|-------------------|
| `_originRef` | `msb:originRef` (lazy-init from workspace ID) | No (separate key) |
| `_storageRef` | `msb-workspace-id` (fresh at export time) | No (export-only) |
| `_changeLog` | `msb:changeLog` (structural operation log) | No (separate key) |
| `_exportedBy` | `msb:exportAttribution` name (conditional) | No (export-only) |
| `_exportedById` | `msb:exportAttribution` id (conditional) | No (export-only) |

### What Each Export Holds

- **Export All** (Projects page) and **Export JSON** (Settings) are backups: `repository.exportAll()`, whole.
- **A tile's Export** (one project) is `exportAll()` narrowed by `narrowToProject()` in `src/features/projects/lib/singleProjectExport.ts` (v0.50.3): the project with all its reforecasts, the pool members assigned in any of them (archived ones included), and the labor rates of the roles those people hold. On a signed-in project the rates in `_costSnapshot` and the names in `_teamSnapshot` are narrowed the same way. Holidays, discount rate, thresholds and the envelope fields above are unchanged.

### What the Import Preview Warns About

Both checks are pure functions of the preview, in `src/lib/utils/importUtils.ts`, and match roles exactly, as `getHourlyRate` does.

- **Imported projects** (`findUnpricedRoles`, v0.49.0): roles in the projects marked add or replace that would have no labor rate.
- **Existing projects** (`findLostRates`, v0.50.4), only with Settings on "Replace with imported": roles that have a rate now and would lose it, in projects the import does not replace. Signed in, a project with a `_costSnapshot` is priced from that card. Another person's card never changes; the reader's own is republished from the new rates at the reader's next edit of the project, so the warning says so. A role of the reader's own project that the card lacks is priced from the reader's settings, so its rate goes at Apply.

### The Rates a Signed-in Project Stores

`_costSnapshot.laborRates` holds only the rates the project uses: one per role in the `_teamSnapshot` stored beside it. Holidays and the discount rate are stored whole.

- **An owner's save** writes both (`resolveOwnerCostSnapshot` in `src/lib/storage/firestoreRepo.ts`). A project with nobody assigned stores an empty list. An owner with no saved rates still publishes nothing.
- **An owner opening the project's page** runs `refreshStoredRates` once (`useStoredRatesRefresh`): one transaction that writes only `_costSnapshot`, and only when it differs. It keeps every stored rate in use as it is, drops the others, and adds the owner's saved rate for a used role that has none. It never creates a first card.
- **A role new to the project, assigned by another member,** has no rate until then. The owner's page and tile use the owner's own rate for it (`effectiveSettings`); every other member sees it at $0 with the "not in labor rates" mark.

### Import Behavior

On import, `_originRef` is preserved from the source file (backfilled with local workspace ID if absent). The `_changeLog` is preserved and an `import` event is appended. `_storageRef` and attribution fields are naturally stripped since `importAll()` only writes domain data to localStorage.

### Design Notes

- `msb-workspace-id` uses hyphen format (not `msb:` prefix) so it is excluded from `STORAGE_KEYS` and survives `repo.clear()`
- Changelog entries are appended from hooks (where structural mutation intent lives), not from the repository layer
- The changelog is capped at 500 entries via `appendToChangeLog()` in `src/lib/storage/fingerprint.ts`

---

## Summary

This architecture document provides:

1. **Complete analysis** of the MyScrumBudget spreadsheet formulas and data model
2. **Clean TypeScript domain model** with global team pool + project assignments
3. **Repository pattern** with shared singleton and migration support
4. **Feature-based folder structure** optimized for solo maintenance
5. **Incremental build plan** with testable milestones (Sprints 1–27 complete, v0.18.8)
6. **Pure calculation functions** with 626 unit tests across 40 test files
7. **Golden-file parity tests** ensuring spreadsheet accuracy

Key design decisions:
- **Global team pool** with per-project assignments (same member can appear multiple times)
- **Budget Ratio** instead of "CPI" to avoid EVM terminology confusion
- **Annual discount rate** converted to monthly (diverges from spreadsheet for clarity)
- **Burn rate uses active months**, not project end date (matches spreadsheet) — *superseded in v0.43.0 (calendar weeks), and again in v0.44.0: the cost of a full working week, ETC ÷ (productive working days ÷ 5)*
- **Productivity is a calculation overlay**, never mutates stored allocations — *and since v0.43.0 is applied per working day, from the same day list as the hours*
- **Pre-aggregated allocation maps** for efficient reactive UI rendering
- **Repository is derived state** (`RepositoryProvider` + `useRepository()`) — the active implementation follows from (storage mode, authenticated user); no module global to fall out of step with the UI
- **Generic `useDebouncedSave<T>`** hook for consistent debounced persistence
- **resolveAssignments()** at hook level keeps calc functions consuming `TeamMember[]`

The design prioritizes:
- Simplicity over abstraction
- Small, focused files
- Predictable patterns
- Seams for future enhancements without over-engineering for MVP
