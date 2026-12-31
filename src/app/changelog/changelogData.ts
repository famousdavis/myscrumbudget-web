// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

export interface ChangelogEntry {
  version: string;
  date: string;
  sections: {
    title: string;
    items: string[];
  }[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.51.0',
    date: '2026-12-31',
    sections: [
      {
        title: 'Changed',
        items: [
          'Charter Budget now works after work has started. The new budget is the money already spent plus the percentile you choose of the work that\'s left. Until now, applying it part-way through a project left out the money already spent.',
          'The panel now says whether your current budget covers the plan, and about how likely it is to be enough. When the plan needs more, a table shows the budget before and after, and how much of the difference comes from spending more or less than planned.',
          'A lower budget is never suggested. When your budget covers the plan, the panel says so. If you want to lower it, choose "Lower the budget..."; it asks you to confirm first.',
          'A reforecast copied from another keeps its percentile and risk answers. It used to go back to the default answers. In a project from before this release, the panel takes the answers from the reforecast where they were last applied, if it\'s still there, and names it.',
          'The Baseline Budget tile now says when the budget was set, for example "Set at P80 on Jul 1, 2026". This replaces the percentile and distribution. It shows only while the budget is the one Charter Budget set. "Stale" now appears only before work starts.',
          'Typing a budget keeps your risk answers. It used to clear them.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'With no work left in the plan, or no cost for it, Charter Budget no longer shows or saves "$NaN". The panel says what\'s missing instead. A project saved that way could be exported but not imported. To repair one, type the budget again in each affected reforecast. If you\'ve already done that, open Edit Project and choose Save Changes.',
          'A CV override or optimism adjustment such as 25.5% now comes back exactly as you entered it. The panel used to round it to a whole percent when you reopened it.',
          'After Undo or Redo, the Charter Budget panel shows the answers that are saved. An answer you have changed but not applied stays as you left it.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'If you applied a charter budget after work had started, open Charter Budget on that project. It says whether your budget covers the plan.',
          'Your existing budgets stay as they are until you change them.',
          'If a MyScrumBudget™ tab has been open since before this release, reload it. Until you do, that tab works out a charter budget the old way.',
        ],
      },
    ],
  },
  {
    version: '0.50.6',
    date: '2026-12-29',
    sections: [
      {
        title: 'Changed',
        items: [
          'A shared project now stores only the labor rates it uses. An existing project is updated the next time its owner opens it.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'If someone other than the owner assigns a person whose role is new to the project, that role is costed at $0 for everyone but the owner until the owner opens the project.',
          'If a MyScrumBudget™ tab has been open since before this release, reload it.',
        ],
      },
    ],
  },
  {
    version: '0.50.5',
    date: '2026-12-27',
    sections: [
      {
        title: 'Maintenance',
        items: [
          'Routine updates to the tools used to develop and test MyScrumBudget. They clear 19 published security advisories, all of them in development tools. Nothing about how the app works, looks or stores your data changes.',
        ],
      },
    ],
  },
  {
    version: '0.50.4',
    date: '2026-12-26',
    sections: [
      {
        title: 'Added',
        items: [
          'The import preview now warns you when "Replace with imported" would remove labor rates your existing projects use. An amber note under Settings names each role that would lose its rate and be costed at $0.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'If a MyScrumBudget™ tab has been open since before this release, reload it.',
        ],
      },
    ],
  },
  {
    version: '0.50.3',
    date: '2026-12-26',
    sections: [
      {
        title: 'Changed',
        items: [
          'Exporting one project now includes only the people and labor rates that project uses. Until now, the file also held your whole team pool and every labor rate. Export All still includes everything.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'If a MyScrumBudget™ tab has been open since before this release, reload it.',
        ],
      },
    ],
  },
  {
    version: '0.50.2',
    date: '2026-12-26',
    sections: [
      {
        title: 'Changed',
        items: [
          'When you sign in, MyScrumBudget™ asks you to accept the new Terms of Service and Privacy Policy, effective December 31, 2026. If you\'re already signed in and haven\'t accepted them, it signs you out the next time you open it, so that you can accept them when you sign in again.',
          'In Settings, the hint for the export Identifier is now "e.g., team name".',
        ],
      },
      {
        title: 'Notes',
        items: [
          'If a MyScrumBudget™ tab has been open since before this release, reload it.',
        ],
      },
    ],
  },
  {
    version: '0.50.1',
    date: '2026-12-22',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Screen readers now read each guide\'s link on the About page clearly, such as "Open PDF (Quick Reference Guide, opens in a new tab)". Before, it had a stray space and a colon in the middle.',
          'On the About page, a link\'s arrow (↗) no longer drops onto a line by itself when the window is narrow.',
        ],
      },
    ],
  },
  {
    version: '0.50.0',
    date: '2026-12-18',
    sections: [
      {
        title: 'Changed',
        items: [
          'Signing in now shows your account\'s projects, and signing out shows the projects saved in this browser. There is no separate storage choice.',
          'Signing in, signing out or restoring a session never deletes the projects, rates, holidays or team pool saved in this browser. Only a move you choose takes a project out of this browser, once it is safely in your account.',
          'To put projects from this browser into your account, choose Review… in the Account window and tick the ones to move. Each arrives as a new project. You can keep a copy here.',
          'If a project you have open hasn\'t finished saving when you sign out, you can keep its changes in this browser, and they are offered when you next sign in. Other unsaved changes, such as settings, can\'t be kept this way, and MyScrumBudget™ tells you so.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'Closing a tab no longer drops the last change made in this browser when an earlier session had ended.',
          'If MyScrumBudget™ can\'t reach your account when you open a page, it says so and keeps trying, instead of showing an empty list. Nothing can be changed there until your account has loaded.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'If a MyScrumBudget™ tab has been open since before this release, reload it.',
        ],
      },
    ],
  },
  {
    version: '0.49.3',
    date: '2026-12-17',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Uploading no longer replaces your account\'s rates and team pool. Uploading this browser\'s projects used to write its labor rates, holidays, thresholds, discount rate and team pool over the ones in your account. Your account now keeps what it has, and a new account takes this browser\'s. The upload adds the people your projects use, and a rate for any of their roles that your account doesn\'t have.',
          'Uploading never changes a project that\'s already in your account. If you uploaded an older copy of a project you own, such as one imported from a backup, it used to replace the project in your account and remove everyone you had shared it with. It now arrives as a new project.',
          'Signing out no longer deletes what\'s saved in this browser. With cloud storage, signing out used to delete this browser\'s projects, rates and team pool, even if they had never reached your account. They now stay, so anyone who uses this browser can see them.',
          'Clear Local Data removes only what\'s in your account. A project that couldn\'t be read, or that you changed or added after the upload started, stays in this browser. So do rates and people that your account doesn\'t have.',
          'A change you make just before signing out is kept. If you typed a new value in Settings and then clicked Sign out, the change was dropped.',
        ],
      },
      {
        title: 'Added',
        items: [
          'You can use your account without uploading. When you choose Cloud and this browser has projects, the question has a new button, Use Cloud Without Uploading. Your local projects stay in this browser.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'If a MyScrumBudget tab has been open since before this release, reload it.',
        ],
      },
    ],
  },
  {
    version: '0.49.2',
    date: '2026-12-13',
    sections: [
      {
        title: 'Fixed',
        items: [
          'A change you just made is no longer lost when something else in your account changes at the same moment. With cloud storage, an edit to a project could be undone if, within about half a second, a collaborator saved another project or you were added to a project. A change in Settings or the Team Pool could be undone the same way when another part of your settings was saved at that moment, such as a project\'s colour or archive setting. The page went back to the earlier version, and your next change then saved that older version over it. Your change now stays on screen and in your account. When the same project is changed elsewhere at the same moment (by a collaborator, or by you in another tab or on another device), when your Settings or Team Pool are changed at the same moment in another tab or on another device, or when you make another change in Settings or the Team Pool while a role rename in Settings is still being saved, the result is as before.',
        ],
      },
    ],
  },
  {
    version: '0.49.1',
    date: '2026-12-12',
    sections: [
      {
        title: 'Fixed',
        items: [
          'When stored data cannot be read at all, the app no longer says that importing a previous export will restore it. That was true only for settings, and only when you choose Replace with imported: an unreadable project list stops the import, and an import cannot write an unreadable team pool. The message now says that nothing was changed or deleted, and points you to the Help Center at the top of the page.',
          'The Projects page no longer treats an unreadable project list as a new workspace. It used to say "Please check your connection." and show the Welcome panel. It now shows one line saying that your saved projects could not be read and that nothing was changed or deleted, with a link to the Help Center.',
          'Importing a file while your project list cannot be read now gives the same message, instead of "Please try again.", which could not help. Any other failure there still says "Please try again."',
          'Import results no longer show an internal storage name. When your team pool cannot be read, the result says that the imported team members were not added.',
          'The Settings page no longer says an import will restore settings it cannot read. It now says to import a previous export and choose "Replace with imported" for Settings.',
        ],
      },
      {
        title: 'Added',
        items: [
          'The import preview now says what happens when your saved settings or team pool cannot be read. Under Settings: Replace with imported replaces the unreadable settings with the file\'s, and Keep current leaves them unreadable. Under Team Pool, with Merge or Replace: the file\'s team members cannot be added, so imported projects show them as (Unknown).',
        ],
      },
      {
        title: 'Notes',
        items: [
          'No one has reported reaching this state. It needs stored data damaged outside the app; the app itself does not write such data. Every other error keeps its wording, and nothing about how your data is stored changes.',
        ],
      },
    ],
  },
  {
    version: '0.49.0',
    date: '2026-12-10',
    sections: [
      {
        title: 'Added',
        items: [
          'The import preview now warns when imported projects would be costed at $0. It checks every role in the projects you are adding or replacing against the labor rates those projects will be priced with. If a role has no rate, an amber note under Settings names it, for example "2 roles in the imported projects have no rate in your labor rates, so they will be costed at $0: Analyst, Tester." When the file\'s own rates would price them, the note also says "To use the file\'s own rates, choose Replace with imported", and that this replaces your holidays, dashboard thresholds and discount rate too. The note follows your choices: it changes when you switch Settings or Team Pool, or skip a project. This matters most for a file exported by someone else, whose roles may not be in your rate table.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'In an empty workspace, the import preview now selects the file\'s settings. When you use local storage and have no projects and no team members, for example in a fresh private browser window, Settings starts at "Replace with imported", with a line saying why, so the imported projects are priced with the rates they were made with. Choose Keep current to keep your own. Everywhere else the default is still Keep current. With cloud storage it is always Keep current, because your projects may still be loading when the preview opens.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'To make these checks, the preview now reads your current settings and team pool when you choose a file. If either cannot be read, the preview says it cannot check the roles, keeps Settings at Keep current, and the import works as it did before.',
        ],
      },
    ],
  },
  {
    version: '0.48.0',
    date: '2026-12-05',
    sections: [
      {
        title: 'Added',
        items: [
          'Counts page visits with Vercel Web Analytics, as Privacy Policy 1.5 §2.8 describes. Page addresses are sent without their query string or project identifiers: a project’s page is counted as /projects/[id], and an invitation link’s token is removed. No cookies.',
        ],
      },
    ],
  },
  {
    version: '0.47.7',
    date: '2026-12-05',
    sections: [
      {
        title: 'Added',
        items: [
          'Leave is now on the project’s tile, where Delete is for its owner. On the Projects page, a project someone shared with you shows a Leave button (a door with an arrow) in the top-right corner of its tile, in the place where the owner sees Delete. It asks the same question as Leave inside the project, and when you confirm, the tile goes and a notice says that you left the project. Leave inside the project, under Sharing, is still there. This is for cloud storage only; the owner and anyone using local storage still see Delete.',
          'If leaving from the tile does not succeed, a message says why and stays until you close it, for example “You couldn’t leave “‹name›”: the server could not be reached. Nothing was changed.” Closing it, or choosing Cancel, puts you back on that tile’s Leave button.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'A project shared with you no longer offers a Delete button that the server would refuse with an error.',
          'A long project name no longer runs under the tile’s icons when you point at the tile or move to it with the keyboard, and a very long name with no spaces now wraps inside the tile instead of running past its edge.',
          'Delete on a tile now turns red when you reach it with the keyboard, as it does when you point at it.',
        ],
      },
    ],
  },
  {
    version: '0.47.6',
    date: '2026-12-05',
    sections: [
      {
        title: 'Added',
        items: [
          'You can now leave a project someone shared with you. Open the project, expand Sharing at the bottom of the page and choose Leave project. After you confirm, the project goes from your Projects page and you can no longer open it. Its owner can add you back at any time, without asking you. The owner of a project is not offered this; Leave is only for the people it is shared with, and only when you use cloud storage.',
          'If leaving does not succeed, the page tells you why, for example "You couldn’t leave “‹name›”: the server could not be reached. Nothing was changed." Anything you had just typed is saved before the app tries to leave, so a failed attempt loses nothing.',
        ],
      },
    ],
  },
  {
    version: '0.47.5',
    date: '2026-12-04',
    sections: [
      {
        title: 'Fixed',
        items: [
          'When you open an invitation link and the app finds no pending invitation for you, the message now covers the case where you have already accepted it: "If you have already accepted it, you should already have access." Before, it told you only to check the address or ask the project owner to send a new one, which is the wrong advice for someone who already has access.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'Corrected the code comments and the architecture notes that described how an invited person is found. Since a change to the SPERT® Suite\'s invitation service, it looks the person up by their sign-in account, not by a profile record. Nothing about how the app works changes.',
        ],
      },
    ],
  },
  {
    version: '0.47.4',
    date: '2026-12-03',
    sections: [
      {
        title: 'Maintenance',
        items: [
          'Updates to the tools used to build, develop and test MyScrumBudget: Tailwind CSS 4.3.3, jsdom 29.1.1, jest-dom 6.10.0, the Node.js and React type definitions, and the Next.js lint settings (eslint-config-next 16.4.0). Nothing about how the app works, looks or stores your data changes. The colours the app paints were re-measured against the previous release in both themes and are unchanged.',
          'The vite tool, used only to run the tests, moves to 7.3.7, clearing 5 published security advisories in it. It is not part of the app you load.',
          'Two of these updates were taken a day before they finished the suite\'s 60-day waiting period, with William W. Davis\'s approval on 2026-12-03 ("Yes, tonight"): vite 7.3.7, published 2026-10-06 at 05:11 UTC (about 59 days; it clears on 2026-12-05 at 05:11 UTC), and eslint-config-next 16.4.0, published 2026-10-06 at 18:26 UTC (about 58 days; it clears on 2026-12-05 at 18:26 UTC). Both are development tools only, so neither falls under the in-window security exception (§4).',
        ],
      },
    ],
  },
  {
    version: '0.47.3',
    date: '2026-11-30',
    sections: [
      {
        title: 'Fixed',
        items: [
          'In the allocation grid, the ✕ that removes a team member now tells a screen reader whose row it removes, as in "Remove Alice Ray". It was read as "times".',
        ],
      },
    ],
  },
  {
    version: '0.47.2',
    date: '2026-11-30',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Small grey text is easier to read: the help lines in Settings and on a project, the empty-field hints, the "as of" date on project tiles, the notes counter, the dashes in Cost by Period and the "no data" lines under the charts. It reaches 4.8:1 against the page in the light theme and 6.8:1 in the dark (it was as low as 2.6:1 and 3.7:1).',
          'Buttons that are only an icon are easier to see: Delete project, Rename and Delete reforecast, the allocation grid\'s drag handle and ✕, the import preview\'s ✕ and a message\'s dismiss button. They use the same grey as the project tiles\' buttons: 3.9:1 in the light theme and 6.8:1 in the dark (from 1.5:1 to 2.6:1).',
          'Status colours are easier to read: On Track, At Risk and Over Budget; the green and amber figures in Forecast Metrics, the Charter Budget breakdown and the spend line under Actual Cost; and amber notes such as "rate removed", roles with no labor rate, an old "as of" date, a productivity window\'s % above the grid, the Excel import notes and the threshold warnings in Settings. They reach 4.5:1 or better on white and on every tile colour (At Risk was 2.1:1). The printed report\'s At Risk colour matches.',
          'On project tiles, the dates and the Budget and EAC labels are a little darker, so they read on a coloured tile too (7.0:1, from 4.4:1 on the slate tile).',
          'In the allocation grid, the months already covered by actuals are readable: 4.8:1 in the light theme and 6.8:1 in the dark, from 1.5:1 and 2.3:1. They stay lighter than the months still to come. In the dark theme, a 100% cell\'s number is white (5.2:1, from 4.3:1).',
          'Placeholder text in form fields is easier to read: 4.8:1 in the light theme and 6.8:1 in the dark, from 2.9:1 and just under 4.5:1. So are the "Select role…" and "$0" hints and the Getting Started step numbers.',
          'The collapsible sections in Settings and on a project page now tell a screen reader whether they are open, and their names no longer include the arrow. A section with a count reads as "Sharing 3", not "Sharing3".',
        ],
      },
    ],
  },
  {
    version: '0.47.1',
    date: '2026-11-28',
    sections: [
      {
        title: 'Fixed',
        items: [
          'The help line under Dashboard Thresholds in Settings now says where a project\'s status shows: on the Projects page tiles, on each project\'s page and in its printed report. It said "on the dashboard", the page now called Projects.',
          'The import dialog\'s two notes about cloud projects still loading now say "the Projects page". They said "the dashboard".',
          'In the Charter Budget panel\'s CV breakdown, a favorable answer now shows a plain minus sign, as in "-5%", so a copied value pastes into a spreadsheet as a number. It used the typographic minus sign "−", which pastes as text.',
        ],
      },
    ],
  },
  {
    version: '0.47.0',
    date: '2026-11-27',
    sections: [
      {
        title: 'Changed',
        items: [
          'The About page has a new layout, shared across the SPERT® Suite apps: what MyScrumBudget™ is, how it works, its two guides, your data and storage, and the version and license. Each guide opens in a new tab, with its description from the Help Center, and a link leads to MyScrumBudget\'s page in the Help Center. "Version and license" shows the version, with a "What\'s new" link to this changelog, the source code, the license, the trademarks and the GNU GPL\'s warranty text. The page no longer points to Settings for Import, which is on the Projects page, and the line under its title is gone.',
          'The page description that search engines and link previews show now reads "Project budget forecasting for any project type", the tagline in the header. It read "Scrum project budget forecasting tool".',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'The dates on the Changelog page are easier to read: 4.8:1 against the page in the light theme and 6.8:1 in the dark, from 2.6:1 and 3.7:1.',
          'In a new year, the © year in the footer and on the About page shows the new year without the page reporting an error as it loads. Both come from one place, so they always agree.',
        ],
      },
    ],
  },
  {
    version: '0.46.0',
    date: '2026-11-26',
    sections: [
      {
        title: 'Added',
        items: [
          'With no projects, the Projects page now shows a Welcome panel, as in the other SPERT® Suite apps: "Welcome to MyScrumBudget™", a line about what the app does, the three Getting Started steps, and a Create New Project button. It spans the page like the project tiles do. Before, a narrower "Getting Started" card showed, with its own Create Project button inside step 3.',
          'If MyScrumBudget itself fails to start or draw, it now shows "Something went wrong" with a Reload button, in your light or dark theme. Before, the framework\'s own "This page couldn\'t load" screen showed, in the system\'s colours.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'With every project archived, the Projects page now says, on one line, “All projects are archived. Select "Show archived (N)" to see them.”, where N is how many there are. It sits just under the Show archived box and is easier to read.',
          'The About page\'s subtitle now matches the tagline in the header: "Project budget forecasting for any project type".',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'Some small grey text was hard to read: the line under an empty Team Pool, "Project not found.", the "TM" marks on the About page and its licence notice. It now reaches at least 4.8:1 against the page in the light theme and 6.7:1 in the dark (it was as low as 2.6:1 and 3.7:1).',
          'The "Back to Projects" link under "Project not found." is easier to read in the dark theme (6.7:1, from 3.4:1).',
          'A project tile\'s drag handle is easier to see: it now uses the same grey as the tile\'s other buttons (3.9:1 in the light theme, 7.0:1 in the dark, from 1.5:1 and 2.3:1), and it no longer fades on an archived project, where it still works.',
          'While a project page loads, it no longer draws a second, empty title bar under the page\'s heading.',
          'A printed project report keeps its own last line, "Generated by MyScrumBudget" and the version. The app\'s footer still does not print.',
          'The red message shown when signing in from a project invitation fails is easier to read in the light theme (5.9:1, from 4.4:1).',
        ],
      },
    ],
  },
  {
    version: '0.45.0',
    date: '2026-11-23',
    sections: [
      {
        title: 'Changed',
        items: [
          'MyScrumBudget now uses the same layout as the other SPERT® Suite apps. The left sidebar is gone: across the top, a first row holds the MyScrumBudget name, its tagline, the theme button and the storage button, and a second row holds the navigation, with Projects and Team Pool on the left and Settings, About and Help Center on the right. The page you are on is underlined.',
          '"Dashboard" is now called "Projects", in the navigation and as the page\'s heading. Links that said "Back to Dashboard" now say "Back to Projects". Every page inside a project still marks Projects as the current page.',
          'The theme switch is now one button that steps through System, Light and Dark. Your saved choice is kept.',
          'The terms notice, the local-storage caution and the project invitation now appear just under the navigation, across the full width of the page.',
          'On wide screens the page now uses up to 1,600 pixels, the same width as the other SPERT® Suite apps, and the project tiles show four to a row. Settings, About and the changelog stay narrower, so they are easier to read.',
          'Help Center now comes after About.',
          'In dark mode the background is now the same dark blue-grey as the other SPERT® Suite apps.',
          'The menu button for phone-sized windows has been removed. MyScrumBudget is designed for desktop and tablet windows.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'An address that does not exist now shows "Page not found" inside the app, with a link back to Projects.',
          'Every page keeps its heading while it loads, and a project that cannot be found now says so under a "Project" heading.',
          'At 150% browser zoom the project page no longer scrolls sideways: its reforecast bar wraps onto two lines in narrower windows.',
          'Opening the app in dark mode no longer briefly shows the light version of the MyScrumBudget icon.',
        ],
      },
    ],
  },
  {
    version: '0.44.14',
    date: '2026-11-23',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Footer links are now readable in dark mode. Version, Keyboard shortcuts, SPERT® Suite, Terms of Service, Privacy Policy and License are drawn in a lighter blue on the dark footer, and stay readable when you point at them.',
          'The storage chip at the top right is easier to read. "Local only" is a darker grey in light mode, "Sign in" is a lighter blue in dark mode, and the lock icon is drawn in the same readable grey as its label.',
          'The sidebar now shows which page you are on. The current item is drawn in blue with a bar along its left edge, and screen readers announce it as the current page. Any page inside a project marks Dashboard.',
          'The "Skip to main content" link no longer peeks out at the top of every screen. It stays hidden until you press Tab, as before.',
          'The New Project and Edit Project forms no longer send you out of the app. Cancel and a successful save now go to the dashboard (New Project) or to the project\'s page (Edit Project), even when you opened the form from a link in another site or a new tab.',
        ],
      },
    ],
  },
  {
    version: '0.44.13',
    date: '2026-11-22',
    sections: [
      {
        title: 'Changed',
        items: [
          'The icons on each Dashboard project tile (export, clone, archive, colour and delete) are now a darker grey that stands out clearly against every tile colour, in light and dark mode. It is the grey the other SPERT® Suite apps use for these icons. The ring of the colour button on a tile with no colour set is drawn in the same grey, and the archive icon turns a deeper amber when you point at it, so it never gets fainter on hover.',
          'An archived project\'s tile now fades only its name, details and drag handle, not its buttons, so Unarchive and Delete are as easy to see as on any other tile. The tile\'s colour and border are no longer faded either; the "Archived" label still marks it, and pointing at the tile still brings everything back to full strength.',
        ],
      },
    ],
  },
  {
    version: '0.44.12',
    date: '2026-11-21',
    sections: [
      {
        title: 'Changed',
        items: [
          'The MyScrumBudget name at the top of the sidebar is now in MyScrumBudget\'s own green, the colour of its icon, as a gradient, from a lighter green on the left to a deeper green on the right, in light and dark mode. Its size, weight and place are unchanged, and so is the small ™ beside it. If your computer is set to increase contrast, the name is drawn in solid dark text instead, or solid light text in dark mode. Nothing about how the app works or stores your data changes.',
        ],
      },
    ],
  },
  {
    version: '0.44.11',
    date: '2026-11-16',
    sections: [
      {
        title: 'Added',
        items: [
          'A Help Center link in the sidebar opens the SPERT® Suite Help Center, with every MyScrumBudget guide in one place, in a new tab. It sits just above About.',
        ],
      },
      {
        title: 'Security',
        items: [
          'A security update to Next.js, the framework MyScrumBudget is built on. It clears one published security advisory. Nothing about how the app works, looks or stores your data changes.',
        ],
      },
    ],
  },
  {
    version: '0.44.10',
    date: '2026-11-14',
    sections: [
      {
        title: 'Maintenance',
        items: [
          'Routine updates to the tools used to develop and test MyScrumBudget. Nothing about how the app works, looks or stores your data changes.',
        ],
      },
    ],
  },
  {
    version: '0.44.9',
    date: '2026-11-14',
    sections: [
      {
        title: 'Security',
        items: [
          'A security update to Next.js, the framework MyScrumBudget is built on, and to sharp, the image library that comes with it. Together with a small update to a library used when the app is built, it clears 24 published security advisories in the libraries the app depends on. Nothing about how the app works, looks or stores your data changes.',
        ],
      },
    ],
  },
  {
    version: '0.44.8',
    date: '2026-11-14',
    sections: [
      {
        title: 'Security',
        items: [
          'This update clears 40 published security advisories in the software libraries MyScrumBudget is built with. 12 of them are in libraries the app depends on, and 28 are in tools used only to develop and test it. Nothing about how the app works, looks or stores your data changes.',
        ],
      },
    ],
  },
  {
    version: '0.44.7',
    date: '2026-11-08',
    sections: [
      {
        title: 'Changed',
        items: [
          'The Dashboard’s buttons now match the other SPERT® Suite apps. They read Export All · Import · New Project, in that order, each with an icon, and the row wraps on a narrow screen. “Import JSON” is now “Import” and “Export All Projects” is now “Export All”; both work exactly as before. Export All is still greyed out until a project exists, and Import is still unavailable while an import is being applied. The Settings page now names the Import button.',
          'The terms notice and the local-storage caution now appear below the top bar (the theme switch and the sign-in button), above the page, in the same place as in the other SPERT® Suite apps. The invitation banner moves below the top bar too. Their wording and how you dismiss them are unchanged: “Got it” on the terms notice hides it for good, “Got it” on the caution hides it until the next time you open the app, and the switch in Settings turns the caution off.',
        ],
      },
    ],
  },
  {
    version: '0.44.6',
    date: '2026-10-29',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Projects loaded from cloud storage are now checked before they are calculated or shown. Every member of a shared project can save its data, and some values in a project could make the dashboard or the project page stop responding, go blank, or show an empty project list.',
          'If the dashboard cannot display a project, it shows a short notice in that project’s place, and every other project still appears. The project page shows a notice instead of a blank page. Nothing about the project is changed.',
          'Data in a form the app cannot use is left out when the project loads, and the project page says so, naming the project. The next save of the project drops that data. Only values that no version of MyScrumBudget writes are left out.',
          'Reforecasts last saved in cloud storage before version 0.29.0 have no end date. They now open: the app works out their window the same way the 0.29.0 update did for projects stored in the browser.',
          'Projects with very many holidays or productivity windows calculate quickly, with the same results as before.',
          'The sharing panel’s member list now shows a name, email or role only when it is text.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Figures for a reforecast now cover at most its first 100 years. A reforecast window could be set to end thousands of years away, which made the calculation and the allocation grid unusably slow. The figures, charts and grid now stop after 100 years. Whenever that applies, the project page says so, and the project’s dashboard card shows “First 100 years only”. The reforecast’s stored dates and allocations are unchanged.',
        ],
      },
    ],
  },
  {
    version: '0.44.5',
    date: '2026-10-25',
    sections: [
      {
        title: 'Added',
        items: [
          'A security.txt file (RFC 9116), so a security researcher can find where to report a vulnerability: by email to security@spertsuite.com, or privately through MyScrumBudget’s GitHub repository. Nothing about how the app works, looks or stores data changed.',
        ],
      },
    ],
  },
  {
    version: '0.44.4',
    date: '2026-10-25',
    sections: [
      {
        title: 'Changed',
        items: [
          'The SPERT® Suite Terms of Service and Privacy Policy have new editions, version 1.4 of each, effective October 26, 2026. If you use cloud storage, you’ll be asked to accept them the next time you sign in; if you are signed in, MyScrumBudget signs you out the next time you open it, so that you can. The acceptance MyScrumBudget had recorded was for the October 5, 2026 editions, and from now on it records the edition you actually accept. Nothing changes if you use MyScrumBudget without signing in.',
          'The new editions replace a personal contact address with the SPERT® Suite’s own addresses (privacy@, security@ and contact@spertsuite.com), name Microsoft as the provider for email to those addresses, and clarify several disclosures.',
          'The copies of the Terms and Privacy Policy kept in this project’s repository now match the October 26 editions published on spertsuite.com.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'If you stay signed in between visits, you are now asked to accept new Terms too. Before, when you came back still signed in from an earlier visit, a new edition of the Terms of Service and Privacy Policy could be recorded as accepted without being shown to you. Now, the next time you open MyScrumBudget, it signs you out, and asks you to accept the new editions when you sign in again — as GanttApp and SPERT® CFD already do. If you have already accepted the current editions on another device, you stay signed in.',
        ],
      },
    ],
  },
  {
    version: '0.44.3',
    date: '2026-10-25',
    sections: [
      {
        title: 'Security',
        items: [
          'Signing out now clears the record, kept in this browser, that the Terms of Service were accepted. The next person who signs in on the same browser is asked to accept the Terms, rather than being let through on an earlier acceptance. This matters most on a shared computer.',
          'If you had the first-run Terms notice showing and had not dismissed it, it reappears after you sign out.',
        ],
      },
    ],
  },
  {
    version: '0.44.2',
    date: '2026-10-25',
    sections: [
      {
        title: 'Security',
        items: [
          'The site now sends a stronger HTTP Strict-Transport-Security header (max-age=63072000; includeSubDomains; preload), telling browsers to use HTTPS for this site and its subdomains and making it eligible for the browser preload list. This matches the other SPERT® Suite apps.',
          'The release workflow now declares least-privilege permissions (read-only access to the repository). Nothing about how the app works, looks or stores data changed.',
        ],
      },
    ],
  },
  {
    version: '0.44.1',
    date: '2026-10-05',
    sections: [
      {
        title: 'Changed',
        items: [
          'The SPERT® Suite Terms of Service and Privacy Policy have new editions, version 1.3 of each, effective October 5, 2026. If you sign in to use cloud storage, MyScrumBudget asks you to accept them again: the acceptance it had recorded was for the April 5, 2026 editions, and from now on it records the edition you actually accept. Nothing changes if you use MyScrumBudget without signing in.',
          'None of the changes alters what MyScrumBudget collects or does. The documents now describe database backups (daily backups kept for up to 98 days, point-in-time recovery for up to 7 days), that data is stored at rest in the United States, and project sharing and invitation emails.',
          'The copies of the Terms and Privacy Policy kept in this project’s repository still held the April 5 editions, three re-issues behind. Both now match the October 5 editions published on spertsuite.com.',
        ],
      },
    ],
  },
  {
    version: '0.44.0',
    date: '2026-10-02',
    sections: [
      {
        title: 'Added',
        items: [
          'The Actual Cost tile now tells you whether you are under, on or over plan. Whenever an Actuals Through date is set, a line under the actual cost compares it with what the plan expected to spend up to that date — for example "▼ $2,360 under plan" in green, or "▲ $1,640 over plan" in red. Hover over the line to see the planned figure. The plan\u2019s figure is worked out day by day exactly like the ETC, so weeks with holidays, part weeks and months where allocations change are all accounted for. The printed report shows the same comparison as "Planned to Date" and "Spend vs Plan".',
        ],
      },
      {
        title: 'Changed',
        items: [
          'The weekly burn rate is now the cost of a full working week. It is the ETC divided by the weeks of planned work left, with holidays and productivity windows taken out — so for a team whose allocations stay the same, it is exactly what one normal working week costs: the team\u2019s hourly cost × 40. That is the number to compare a week\u2019s actual spend with. Until now it was spread over calendar weeks, holiday weeks included, which made it lower than a normal week\u2019s cost, so a week that came in under plan could look over it. Hover over the Weekly Burn Rate card for a short explanation.',
          'ETC divided by the weekly burn rate is now the weeks of work remaining, not calendar time. A forecast that includes Thanksgiving week and a two-week Christmas break reads about three weeks shorter than its dates.',
          'Months with no allocations no longer count toward the burn rate\u2019s weeks, so a team that finishes before the forecast\u2019s end date still shows what its working weeks cost.',
          'A screen reader now announces the amount on the Actual Cost and Baseline Budget tiles, and the new line under Actual Cost, instead of only "Edit Actual Cost".',
        ],
      },
      {
        title: 'Known limitations',
        items: [
          'The planned figure comes from the allocations the forecast holds for the weeks already elapsed. If you clear past months\u2019 allocations in a later forecast, the planned figure drops with them.',
        ],
      },
    ],
  },
  {
    version: '0.43.0',
    date: '2026-10-02',
    sections: [
      {
        title: 'Fixed',
        items: [
          'The weekly burn rate now covers the weeks your forecast actually runs. It used to divide ETC by a week count built from whole months — every month the project touched counted as a full month. A project running from Monday, October 19 to Tuesday, February 9 (16 weeks and 2 working days) was spread over 22 weeks, so its burn rate read about a quarter too low. It now divides ETC by the calendar weeks from the start date — or the day after your Actuals Through date — to the finish date, counting each Monday to Friday as one week and a partial week by its working days. ETC divided by the burn rate is now the time remaining: 16.4 weeks for that project. One full-time person at $100 an hour burns exactly $4,000 a week.',
          'Holiday weeks still count as weeks. Thanksgiving week or a Christmas break lowers the cost, not the number of weeks: the burn rate is what the project costs per calendar week, including the weeks nobody works.',
          'A productivity window no longer counts a holiday twice. Entering Thanksgiving week both as a company holiday and as a 0% productivity window used to take that week off twice — once as a holiday and again through the window — so the ETC came out too low. A window now reduces only the working days it covers. Weekends and holidays are already days off, so a window over them changes nothing, and you get the same numbers whether you enter time off as holidays, as productivity windows, or as both.',
          'A productivity window used on its own now takes off exactly the days it covers. A 0% window over one Monday-to-Friday week used to remove 5 of the month\u2019s 30 calendar days rather than 5 of its working days, so the ETC came out too high, and a window over a weekend took hours off even though nobody works weekends. Partial factors such as 50% are weighted the same way.',
          'A productivity window that falls before your Actuals Through date, or before the reforecast starts, no longer affects the forecast. It used to reduce the rest of that month.',
          'The percentage shown under a month in the allocation grid is now the one the forecast actually uses. It was worked out separately, so it could disagree with the numbers beside it — for example showing 83% for a holiday week the forecast had already taken off.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'These fixes change the numbers on existing projects. A project that starts or finishes partway through a month will show a higher weekly burn rate — about a third higher for the example above. A project whose allocations stop before its finish date may show a lower one, because the remaining weeks now count. A project that runs whole months changes very little. Projects with productivity windows may show a different ETC, EAC and status colour. Nothing you entered changes; only how it is calculated.',
          'The Productivity Windows panel now says how windows apply: to working days only.',
        ],
      },
      {
        title: 'Known limitations',
        items: [
          'The weekly burn rate no longer matches the figure the original spreadsheet produces, which used the whole-month formula. That difference is intentional.',
        ],
      },
    ],
  },
  {
    version: '0.42.0',
    date: '2026-09-17',
    sections: [
      {
        title: 'Changed',
        items: [
          'A project\u2019s colour, whether it is archived, and the order of your dashboard are now yours alone. Until now all three lived on the project itself, so they were shared: colouring a project changed its colour for everyone it is shared with, archiving it hid it from everyone, and dragging your tiles into a new order rewrote the order for them too. Each person now has their own, kept with their own settings.',
          'Archiving a shared project hides it from your dashboard only. Before this, archiving hid it from every member\u2019s dashboard — the owner\u2019s included — and the only way back was for somebody to find it under "Show archived" and un-archive it.',
          'You can reorder your dashboard even when you are only a viewer on one of the projects. A single view-only project used to make the whole drag fail, so those users could not reorder their own dashboard at all. Nothing on screen said why.',
          'Your first load after this release keeps what you are looking at now. Your current colours, archive states and tile order are copied once into your own preferences; after that, what you change is yours and what other people change is theirs.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'A second tab, a background save or an undo no longer changes a shared project\u2019s colour or archive state for everybody else. Pressing Ctrl+Z on a project page re-saves the version from just before your change, and that copy used to carry both fields with it — so an undo could quietly restore a colour, or an archive, for every member of the project.',
          'Uploading your local data to the cloud from the account menu no longer risks your local copy if your session ends during the upload. The same upload started from Settings has been protected since v0.37.11; the pop-up version was not, and a session expiring mid-upload could clear the local data while the cloud held only part of it.',
        ],
      },
      {
        title: 'Known limitations',
        items: [
          'A shared project may keep a colour or archived state set with an earlier version of the app until you change it; changes you make now affect only you.',
          'An archive somebody else applied before this release stays hidden in your view until you un-archive it — and doing so now affects only you.',
          'Importing a file applies that file\u2019s colours and archive states to YOUR view. A "replace" applies them exactly, so a project with no colour in the file clears the colour you had for it.',
          'A browser tab left open from before this release can still change a shared project\u2019s colour and archive state for other people, until it is reloaded.',
          'In local storage mode there is one set of preferences per browser, exactly as before. Nothing about local mode changes in this release.',
          'Changing a colour, archiving a project or reordering your dashboard while offline now reports a failure instead of waiting to sync. The change is not lost — it is simply not applied — and repeating it once you are back online works.',
          'Cloud behaviour here was verified with automated tests and against a local Firestore emulator, not in a live account.',
        ],
      },
    ],
  },
  {
    version: '0.41.0',
    date: '2026-09-14',
    sections: [
      {
        title: 'Added',
        items: [
          'A project now tells you when roles on its team have no labor rate. Above the allocation grid, a line says how many team members’ roles have no rate and are therefore being costed at $0 — for example, "2 team members\' roles have no labor rate, so they are costed at $0." It appears only when there is at least one, and it counts against the rates the project is actually being priced with (the owner’s published rate card when it has one, otherwise your own).',
          'It is still only the allocation grid that shows you WHICH roles. The count tells you how many; the red role names in the grid tell you who. The dashboard tile and the project summary carry neither — they show the lower number with nothing beside it. That is the same limitation v0.40.0 recorded, narrowed rather than removed.',
          'Collaborators are now told when a project has no published rate card. If someone shares a project with you and its owner has not yet published their rates onto it, the app says so: "This project has no published rate card, so you are seeing your own rates." Until now that situation was completely silent, and two people could see different totals for the same project with nothing on screen to explain it.',
          'The owner still is not told. This retires only HALF of v0.40.0’s known limitation. A project whose owner has never saved a rate table now gives a signal to COLLABORATORS; the owner themselves still sees nothing prompting them to save. That remains open.',
          'Neither line appears when you are working on your own. In local storage, and on any project you own, your rates are simply your rates and there is nothing to disambiguate.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'A change that is refused for permission reasons no longer blames your connection. Saving, deleting, archiving, cloning or reordering something you do not have permission to change used to report "Please check your connection." — the one explanation that is definitely wrong when a permission rule refused the write. It now says "You do not have permission to make this change. If this is a shared project, ask its owner for edit access." This was reachable today: the delete rule requires you to be the project’s owner, so an editor pressing Delete on a shared project was told to check their router.',
          'Reading is deliberately left alone. A failed READ keeps its existing wording, and the cases that were intentionally silent stay silent. The two are different: a read that fails can be recovered by reloading, while a save that fails loses the edit you just made, so only the save has to say something true.',
        ],
      },
      {
        title: 'Known limitations',
        items: [
          'Being told your permission was refused does not save your edit. The message is now accurate, but a rejected save still loses the change, and it is retried only when you next edit something. That half is not fixed here.',
          'The dashboard does not carry the new line. A shared project with no published rate card shows the same numbers on its dashboard tile with nothing beside it, and the explanation only on the project’s own page. That is an inconsistency for one release, not a wrong number.',
          'After you save your own project, your screen is the last to update. Your collaborators get your rates on their next load; your own view of what you just published refreshes when you reload.',
        ],
      },
    ],
  },
  {
    version: '0.40.0',
    date: '2026-09-13',
    sections: [
      {
        title: 'Added',
        items: [
          'Shared projects can now show everyone the same costs — but only after you save each one. When the OWNER of a project saves it, the app records the labor rates, holidays and discount rate that project is being budgeted with onto the project itself. Anyone you have shared it with is then priced with YOUR rates instead of their own, so the Estimate at Completion you see and the one they see finally agree. Before this, six collaborators could open one project and see six different totals.',
          'Owners must open and save each project once for this to take effect. Nothing is applied retroactively — a project you never open again keeps behaving as it did. Any ordinary edit counts as a save, so most projects will pick this up simply through normal use.',
          'Only the owner publishes. If an editor or viewer saves a shared project, the rates on it are left exactly as the owner set them. Their own rate card is never written to someone else’s project.',
          'If you have never saved a labor rate table, nothing is published. The app deliberately does not fall back to the six example roles it ships with — stamping those onto your project would tell your collaborators you had chosen rates you have never seen. Your project keeps working as it does today, with each person pricing it from their own settings.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Exported cloud data now includes the saved cost settings. If you export from cloud storage, projects that have been saved by their owner will carry the rates, holidays and discount rate they were priced with. This is benign: importing ignores the field entirely, and older versions of the app ignore it too. Local-storage exports are unchanged. (v0.39.0’s notes stated that cloud exports were unchanged; that was corrected in v0.38.3, and this release is where the field genuinely starts carrying content.)',
        ],
      },
      {
        title: 'Known limitations',
        items: [
          'Roles missing from the owner’s rate card show as $0, and only the allocation grid marks them. In the allocation grid, a team member whose role has no matching rate has their role shown in red with a "Role not in labor rates" tooltip. The dashboard tile and the project summary do NOT carry that marker — they simply show the lower number. A future release adds a summary that says how many roles were affected.',
          'A project whose owner has never saved a rate table gives no signal at all. It quietly keeps the old behaviour, and nothing on screen says so. This is a known gap and is the next release’s first item.',
          'The rates a collaborator sees can lag the owner’s. They are refreshed when the owner saves the PROJECT, not when they edit their SETTINGS. A project not saved since a rate change still shows the older rate.',
        ],
      },
    ],
  },
  {
    version: '0.39.0',
    date: '2026-09-13',
    sections: [
      {
        title: 'Added',
        items: [
          'Groundwork so that everyone looking at a shared project can eventually see the same costs. Today, when someone shares a project with you, the app prices it using YOUR labor rates, holidays and discount rate — not theirs, so six people can open the same project and see six different totals. This release adds the ability for a project to carry the cost settings it was actually budgeted with, along with the code that reads and checks them.',
          'Nothing writes those settings yet, so nothing changes for you in this release. No figure on any screen moves, no screen looks different, and no project behaves differently. The part that saves the settings onto a project comes in a later release; this one puts the reading and checking in place first, so that when the saving arrives it lands on ground that has already been tested.',
          'Your exported files are unchanged. This release adds nothing to the JSON you download, and importing a file behaves exactly as before. If a file somehow arrives carrying these settings, they are ignored on import — an imported project keeps using your own rates, which is what it does today.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Cloud-stored projects now include one empty placeholder field. Newly created and newly imported cloud projects record this cost-settings field as empty. It is invisible in the app and changes no number; its purpose is to confirm that the matching permission rules, which were published first, accept it.',
        ],
      },
    ],
  },
  {
    version: '0.38.5',
    date: '2026-09-13',
    sections: [
      {
        title: 'Changed',
        items: [
          'A note in the release checks said the licence is copied into nine projects. It is eight. The licence file is copied byte-for-byte into every project in the suite, and each project carries a check that its own copy still matches. The note explaining that check said the licence lives in nine projects. It has been eight since August 21, 2026, when one project — private, instructor-only and distributed to nobody — withdrew the open-source grant and deleted its copy.',
          'The note now says eight, and says why. It also warns against “correcting” the references to nine that remain in the same note: those describe the July 2026 audit, when there really were nine, and changing them would make them false.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'Nothing about the app changed. A comment in a release check only: no application code, no behaviour, no appearance, no data.',
          'Worth a release on its own because the note is an instruction, not decoration. It tells whoever changes the licence next how many projects to update in the same pass, and a wrong number there sends them hunting for a project that no longer carries the file.',
        ],
      },
    ],
  },
  {
    version: '0.38.4',
    date: '2026-09-13',
    sections: [
      {
        title: 'Changed',
        items: [
          'The licence\u2019s trademark clause now names famousdavis, LLC. The SPERT\u00ae Suite business \u2014 the spertsuite.com website, the hosting it runs on, and the SPERT\u00ae, Statistical PERT\u00ae and Estimation Made Easy\u00ae trademarks \u2014 transferred to that company on September 12, 2026. The clause still named the previous owner while the newly published Terms of Service named the company, so two published legal documents disagreed about who owns the marks.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'No change to how the app behaves. Licence text only: no application code, no data, no appearance.',
          '\u26a0\ufe0f Copyright in the software did not transfer, and the licence still says so. It is held by William W. Davis, MSPM, PMP personally and licensed to the company. The clauses requiring his name to be kept as the author, and withholding his name from promotional use, are unchanged \u2014 as are the copyright notices in every source file, the footer, and the About page\u2019s credit. Two different names now appear in the licence and both are correct: the company operates the service, the individual owns the code.',
          'Nothing you may do with this software changed. It is still the GNU General Public License v3 with the same additional terms \u2014 the code is free to take, change and share, a modified version must still be released under a different name, and credit to the original author must still travel with it.',
          'The licence is one file copied byte-for-byte into eight projects, each of which pins a checksum of it, so changing it in one place alone fails the other seven at once. All eight were updated in the same pass and are released separately.',
        ],
      },
    ],
  },
  {
    version: '0.38.3',
    date: '2026-09-12',
    sections: [
      {
        title: 'Notes',
        items: [
          'No change to how the app behaves. This release corrects statements in the source code that were wrong, and records one thing v0.38.2 changed without saying so.',
          'If you use cloud storage, the file you get from Export gained a field in v0.38.2. Each project now carries the copy of team-member names and roles that v0.38.2 started reading, so a project exported from the cloud is a little more self-describing than it was. It is harmless: importing such a file ignores the field, older versions of the app ignore it too, and exports made in local-only mode are unchanged. It was not mentioned at the time because the release notes said the export format was unchanged, which was true for local storage and not true for cloud.',
        ],
      },
    ],
  },
  {
    version: '0.38.2',
    date: '2026-09-12',
    sections: [
      {
        title: 'Fixed',
        items: [
          'A project shared with you now shows the owner\u2019s team members by name. Every row of the allocation grid read "(Unknown)" with an empty role. Team members belong to each person\u2019s own Team Pool, and a shared project stores only a reference to the owner\u2019s pool members \u2014 which you do not have and cannot be given, because a pool is private to its owner. The app has always written a copy of the names and roles into the shared project for exactly this purpose, and has done so since cloud storage shipped; it was simply discarded again when the project was read back, so nothing was ever able to use it. It is now read, and the grid, the dashboard tile and the project summary all fall back to it whenever your own pool does not recognise a member. Your own pool still wins where it does know someone, so a person who is in both keeps the name and role you gave them.',
          'The forecast on a shared project was being costed at zero. This is the same defect and the more consequential half of it, so it is stated separately. Hourly rates are looked up by a member\u2019s role, an unresolved member has no role, and a role that matches nothing is charged at $0 per hour. A shared project therefore showed a full allocation grid and an Estimate to Complete of $0, with nothing on screen indicating that the team had failed to resolve \u2014 the numbers simply looked finished and were wrong. Roles now resolve, so the forecast is calculated.',
          'Every reforecast, not just one of them. Each reforecast keeps its own team, but the copy written into the shared project only ever covered whichever reforecast the owner happened to have selected. Selecting any other one from the dropdown showed "(Unknown)" again, and the dashboard tile \u2014 which reads the most recent reforecast rather than the selected one \u2014 could disagree with the project page for the same reason. The copy now covers every reforecast in the project.',
          'Collaborators can no longer erase the names for each other. Where you have edit access to someone else\u2019s project, saving it used to rewrite that stored copy of the names using your pool, silently dropping every member you do not have \u2014 which is all of them, and for everyone else viewing the project, not just for you. Saving now preserves names it cannot resolve and only updates the ones it can.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'Costs on a shared project are still calculated with your own labor rates, not the owner\u2019s \u2014 a known limitation, not a settled design. The stored copy of the team carries names and roles but no rates. So the same project can show a different Estimate to Complete to two people, and if your rate table has no entry for one of the owner\u2019s roles, that person is still costed at $0 per hour. Until this is addressed, reviewing someone\u2019s figures as they see them means matching their rate table in your own Settings. Making a shared project read identically for everyone it is shared with \u2014 one source of truth, in the owner\u2019s stored project \u2014 is being looked at as its own piece of work.',
        ],
      },
    ],
  },
  {
    version: '0.38.1',
    date: '2026-09-12',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Accepting an invitation now works when you signed in with Microsoft. Firebase records every Microsoft sign-in \u2014 work and school accounts included, not only personal ones \u2014 as having an unverified email address, and the app refused to even ask the server to look for your invitation in that state. It then waited thirty seconds and told you the link "didn\u2019t match your account". Your email was never compared. The app no longer makes that decision at all: it always asks the server, which is the only place that knows whether an invitation matches you. The matching server-side change that accepts Microsoft accounts ships separately; until it is live, a Microsoft sign-in is refused there instead, and the banner now says that plainly rather than blaming your address.',
          'The invitation banner now tells you what actually happened, as soon as it is known. There are four outcomes and each has its own message. The invitation was accepted here, with the project names, as before. It was accepted in a different SPERT app \u2014 which is what happens when you open, say, a Story Map invitation and land in MyScrumBudget \u2014 and the message names that app so you know where to go. No pending invitation was found for the address you signed in with, which is shown so you can check it against the address the invitation was sent to, or ask the owner to send a new one. Or the server refused or could not be reached, with a message specific to the reason. Previously only the first of these had a message of its own; every other case waited thirty seconds and then showed the same "didn\u2019t match" text \u2014 including the second case, where the invitation had in fact been accepted. The thirty-second wait remains only as a fallback for when no answer arrives at all, and its message now says that instead of guessing.',
          'One thing this release cannot yet claim. It has been verified in tests and in the browser with simulated server answers. The first real Microsoft sign-in that accepts an invitation after both halves are live is the proof that the whole chain works, and that has not happened yet.',
        ],
      },
    ],
  },
  {
    version: '0.38.0',
    date: '2026-09-06',
    sections: [
      {
        title: 'Changed',
        items: [
          'Damaged saved data can no longer take the rest of your work with it. All of your projects live under one entry in the browser\'s storage, and until now the app read that entry all-or-nothing: if any single project in it was unreadable, the read reported that you had no projects at all. Every action that saves — editing a project, creating one, deleting one, dragging tiles into a new order — reads the list first and then writes it back, so the next thing you did wrote a list with everything else missing, permanently. The same was true of your team pool, and of your labor rates and holidays, where an unreadable entry loaded as the six built-in default rates and one ordinary edit then saved those defaults over your real ones. Reading now keeps everything it can read and sets aside only what it cannot, and every save carries the set-aside parts through untouched, so nothing is discarded and nothing is quietly rewritten. Where there is nothing readable to keep — the whole entry is damaged rather than one item in it — the app now refuses to save over it and tells you, rather than replacing it. To be clear about what prompted this: no report of this happening exists and we could not find any way the app itself produces such an entry, so this is hardening against damage arriving from outside — a browser writing a partial value, an extension, or a manual edit — not a fix for something known to have hit anyone.',
          'Exports say so when they are incomplete. If anything in your saved data cannot be read, the export still runs and still contains everything readable, but the confirmation message now tells you how many entries were left out. Previously an export in that state produced an empty or short file with no indication, which mattered most for the people most likely to be exporting: someone taking a backup before clearing their browser would have been left with a file that quietly did not contain their work.',
          'The Settings page no longer loads forever if your saved settings cannot be read. It now explains what happened, and says that nothing has been changed and that importing a previous export will restore them. Your labor rates, holidays and thresholds are left exactly as they are on disk rather than being replaced with defaults.',
          'Signing out no longer clears local data it could not read. Signing out of cloud mode clears the local copy only once the cloud copy is confirmed present, and the check for whether there is any local data to worry about treated unreadable data as no data. It now treats it as data worth keeping.',
          'One trade worth stating plainly, because it is a cost and not a detail. Setting an unreadable entry aside and carrying it through means it is preserved as a value, not as the exact original text: the first save after the damage rewrites the whole entry, and a handful of things do not survive a rewrite unchanged — a number too large to represent becomes empty, negative zero becomes zero, whole numbers beyond about sixteen digits lose their last digits, and repeated keys collapse to one. Eight of ten shapes we measured changed in some way, four of them meaningfully. Nothing the app reads is affected, because these entries are by definition ones it cannot read — but if you later recover one by hand you get the value as the browser parsed it, not the bytes originally stored. The alternative was to refuse to save anything at all until the damage was resolved, which preserves the original text exactly and leaves you unable to use the app; this is the trade we chose, and it is why.',
        ],
      },
    ],
  },
  {
    version: '0.37.24',
    date: '2026-09-06',
    sections: [
      {
        title: 'Changed',
        items: [
          'Undoing a fill or a range-delete is now one press instead of one press per cell, and a large fill no longer wipes out your earlier undo history. Every cell of a multi-cell change was recorded as its own separate undo step. Filling two rows across twenty-five months is fifty cells, and the app only keeps the last fifty undo steps \u2014 so a single fill of that size used up the entire history and everything you had done before it became permanently un-undoable. That is the reason this changed: the cost was never just the extra keypresses, it was losing the ability to undo unrelated earlier work. A fill or a range-delete is now a single step, so one Ctrl+Z (Cmd+Z on a Mac) takes back the whole thing and your earlier steps stay where they were. Editing one cell is unchanged and still costs exactly one step. Aborting a fill by letting go of the handle without moving it still records nothing at all, so there is no dead press to work through afterwards. One limit worth stating: pressing Delete over cells that were already empty still records a step \u2014 it is now one step instead of one per cell, but it is not nothing.',
        ],
      },
    ],
  },
  {
    version: '0.37.23',
    date: '2026-09-06',
    sections: [
      {
        title: 'Fixed',
        items: [
          'The fill handle \u2014 the small blue square at the corner of a selection that you drag to copy a value across cells \u2014 is now four times easier to hit. It was an 8-pixel square, and because its white border is drawn inside that, only a 6-pixel blue dot was visible: a target small enough that it was regularly missed even when aimed at deliberately. The square you see is unchanged, but the area that responds to the mouse now extends 8 pixels further left and further down, behind the bottom-right corner of the cell. It is not extended to the right, where the extra area would sit underneath the pinned column of remove buttons and do nothing. That left-hand extension also fixes a case where the handle could not be grabbed at all: when a selected cell is scrolled under the pinned remove-button column, the old handle was completely covered and no click could reach it, and part of it is now reachable. One trade-off worth knowing: clicks in a small strip just below a selected cell now grab the fill handle instead of selecting the cell underneath, and pressing the handle without dragging clears the selection.',
        ],
      },
    ],
  },
  {
    version: '0.37.22',
    date: '2026-09-05',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Typing over a cell that already has a value now replaces it. Double-clicking a cell holding 50% and typing 75 used to give "5075", which the grid quietly capped at 100% \u2014 the editor opened with the cursor after the existing number instead of selecting it, so everything you typed was added to what was already there. The value is now selected when the editor opens from a double-click or from pressing Enter, so the first thing you type replaces it, exactly as a spreadsheet does. Opening the editor by typing a digit is unchanged: that digit is the start of what you are typing, so it is left alone and the next digit follows it.',
          'Emptying a cell from its editor now works. Clearing the box and pressing Enter previously did nothing at all, leaving the old value in place with no way to remove it except the Delete key on a selected cell. An empty editor now clears the cell. This applies however you finish the edit \u2014 pressing Enter, pressing Tab, or clicking away all commit an emptied editor and clear the cell, which is new. Typing something that is not a number, such as a stray letter, still changes nothing: a typo will not wipe a cell.',
        ],
      },
    ],
  },
  {
    version: '0.37.21',
    date: '2026-09-05',
    sections: [
      {
        title: 'Changed',
        items: [
          "Finishing a fill-drag now leaves the grid with nothing selected. Since v0.37.20 the cells you dragged from stayed selected after the copy landed. They no longer need to be, and leaving them selected was a small hazard: the selection is what the Delete key acts on, so coming back later and pressing Delete meaning to clear one cell would have cleared the whole range you had copied from. After a completed fill the grid is now in its resting state, with no selected or focused cell, so the next thing you do starts from a click. Cancelling a fill by switching away from the window still leaves your selection exactly as it was, including the corner a Shift-click extends from, because nothing was copied.",
        ],
      },
    ],
  },
  {
    version: '0.37.20',
    date: '2026-09-05',
    sections: [
      {
        title: 'Fixed',
        items: [
          "Pressing the fill handle no longer makes the selected cells lose their borders. On a real mouse or trackpad the moment the fill handle was pressed the grid treated that press as a click outside the grid: the handle removes itself from the page as soon as a fill-drag starts, and the click-outside check ran a fraction later on an element that was no longer there. The selection was cleared, so the source cells lost their borders and the handle vanished, while the preview dashes and the copy itself carried on working from the drag's own record. This only happens with real pointer input, which is why automated tests never saw it. Two things changed: a press on an element that has just removed itself is no longer treated as a click outside the grid, and while a fill-drag is in progress the source cells are drawn from the drag itself, so they stay marked whatever happens to the selection, with the selection put back to the dragged range when the drag ends or is cancelled. Nothing changes when the selection was never lost, including which corner a Shift-click extends from.",
        ],
      },
    ],
  },
  {
    version: '0.37.19',
    date: '2026-09-04',
    sections: [
      {
        title: 'Fixed',
        items: [
          "The cells you selected stay visibly selected while you drag the fill handle. The previous release marked the cells a fill-drag will change with a dashed blue border, but that blue is the same blue the grid uses for the selection itself, so the moment the fill handle was grabbed the selected cells and the cells about to be filled differed only by a dashed versus solid edge, and the selection looked lost. It was not lost; it had only stopped being distinguishable. The fill preview is now a dashed neutral grey (dark grey in light mode, light grey in dark mode), which sits apart from both the selection blue and every allocation shade. The light inner edge that accompanied the blue dash is no longer needed and has been removed, so a previewed cell shows more of its own allocation colour than before.",
        ],
      },
    ],
  },
  {
    version: '0.37.18',
    date: '2026-09-04',
    sections: [
      {
        title: 'Fixed',
        items: [
          "The highlight showing which cells a fill-drag will change is now visible on cells that already have a value. Dragging the fill handle tinted the destination cells pale blue — but that tint came from the same range of blues the grid uses to show how heavily someone is allocated, so on a cell already sitting at around half-time the two were very nearly the same colour and the highlight could not be seen at all. Destination cells are now marked with a dashed blue border over a light inner edge, which stands out against every allocation shade in both light and dark mode. Each cell also keeps its own allocation shading while it is highlighted, so a previewed cell no longer looks as though it holds a different value than it does.",
        ],
      },
    ],
  },
  {
    version: '0.37.17',
    date: '2026-09-04',
    sections: [
      {
        title: 'Fixed',
        items: [
          "Dropping a project tile between two cards, or in the empty space after the last one, no longer does nothing. Reordering only worked if you released the tile directly on top of another project \u2014 anywhere else and the tile slid back to where it started, with no message to say why. The gaps between cards and the empty space at the end of the grid are now valid places to drop, and the tile lands next to whichever card you released it beside. Dropping into the space after the last card moves the project to the end. Dropping straight onto a card works exactly as before.",
        ],
      },
    ],
  },
  {
    version: '0.37.16',
    date: '2026-09-04',
    sections: [
      {
        title: 'Fixed',
        items: [
          'The Getting Started checklist now completes step 1 when you follow its own link. "Review Labor Rates" opened Settings with the Labor Rate Table collapsed, and the step was only ever marked done if you happened to expand that table yourself. Following the link and coming back therefore left step 1 still showing "1", as though you had not done it. The link now opens the rate table for you and marks the step complete. Reaching Settings any other way still leaves the step outstanding until you actually open the table.',
        ],
      },
    ],
  },
  {
    version: '0.37.15',
    date: '2026-09-04',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Right-clicking inside a selected block of cells no longer collapses it to one cell. Selecting a range and then right-clicking anywhere inside it threw the whole selection away. Right-clicking now leaves the selection alone, and a left-click still moves it as before. If you were part-way through typing in a cell, that value is still saved.',
          'Switching away from the app in the middle of a drag no longer completes the drag behind your back. Dragging the fill handle and then alt-tabbing to another window left the drag running: releasing the mouse afterwards applied the fill you had walked away from. The drag is now cancelled and nothing is written. Dragging out a selection and switching away likewise stops the drag — but keeps the cells you had already selected, so you can come back and carry on.',
          'Clicking or tabbing to a control inside the grid no longer quietly selects the first cell. Focus moving to a row\u2019s remove button, or to the Add member control, was treated as focus arriving on the grid itself, which selected the top-left cell. Pressing Delete after that cleared an allocation you had never chosen. Focusing the grid itself still selects the first cell, as it always did.',
          'The Team Member and action columns now stay on top when you scroll a wide grid sideways. A selected cell used to slide over them: on a long project this hid team member names, and could put a cell on top of the remove button so it could not be clicked at all.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'The fill handle sits just inside the bottom-right corner of the selected cell instead of straddling its edge. It used to overhang by a few pixels. With the column fix above, that overhang would have been covered on the final month, halving the size of an already small target.',
        ],
      },
    ],
  },
  {
    version: '0.37.14',
    date: '2026-09-04',
    sections: [
      {
        title: 'Fixed',
        items: [
          'The allocation grid could act on the wrong team member. The grid remembered your selected cell by its position in the list — row 3, column 2 — and nothing rechecked that position when the list underneath it changed. Sort the rows, drag them into a new order, remove somebody, or have a second browser tab change the team, and your selection stayed pointing at that slot while a different person moved into it. Pressing Delete, or typing a number, then applied your change to whoever now occupied the row. Your selection now follows the person you actually picked, and is cleared if they are no longer on the list.',
          'The grid could vanish mid-drag. If the team changed while you were dragging to fill cells — most likely from another tab, or an undo — the grid could hit an error and disappear from the page until you reloaded. In one variation it had already written part of the fill before stopping, leaving a half-applied change.',
          'Switching to a reforecast with a different date range could save an unusable entry. Reforecasts each carry their own start and end dates. Selecting a cell, then switching to one with a shorter window, left the selection pointing past the last month on screen. Typing a value then saved an allocation with no month attached — nothing appeared on screen while you typed, and the resulting file would later be refused on import. That can no longer happen.',
          'Keystrokes reached the grid while the "Remove Team Member" dialog was open. Pressing Delete or Backspace to answer the dialog also cleared allocation cells behind it. The grid now ignores the keyboard while that dialog is up, and responds again as soon as it closes.',
          'Clicking blank space beside the grid no longer clears your selection. Only clicking genuinely outside the grid does.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Cancelling the "Remove Team Member" dialog now leaves your selection where it was. Previously any click on the dialog — including Cancel — silently cleared it.',
        ],
      },
    ],
  },
  {
    version: '0.37.13',
    date: '2026-09-04',
    sections: [
      {
        title: 'Fixed',
        items: [
          "A release check had been quietly skipping itself, in exactly the situation releases are normally prepared in. The gate confirms that this project's internal notes file declares the same version number as everything else, so those notes cannot drift out of date unnoticed.",
          'Why it was skipping: the check skips when the notes file is not present, which is correct on the automated build server, where the file is deliberately excluded and genuinely absent. But the file is also missing for a second, unrelated reason — when a release is prepared in a separate working copy, the tooling that creates that copy leaves excluded files behind. The check saw the same absence, assumed the build-server reason, and skipped, printing a skip line while the gate went green.',
          'What happens now: the check tells the two reasons apart. On the build server it skips as before; otherwise it reads the notes file from the main working copy, so the check runs even when the release is prepared elsewhere. If it still cannot be found, that is a failure rather than a skip.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'This project is one of the four where that check is switched on, so this closes a real gap here rather than a preventive one. Nine projects share the release script; five declare an empty list of version patterns and never run the check at all.',
          'Release tooling only. No application code changed and nothing about how the app behaves is different.',
        ],
      },
    ],
  },
  {
    version: '0.37.12',
    date: '2026-09-03',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Reordering projects on the Dashboard can no longer delete a project created in another browser tab. With the app open in two tabs, create a project in one and then drag a tile to reorder in the other, and the newly created project was removed for good \u2014 silently, with no error and nothing on screen to say it had happened. Reloading did not bring it back. This affected local (in-browser) storage only; cloud storage never had the problem.',
          'What was going wrong. A drag handed the app a complete list of projects in the order they should appear, and the app rebuilt its stored list from exactly that list. A tab that had never loaded the newest project could not name it, so it was written out of existence. Any project the dragging tab had not seen was lost this way, not only ones just created.',
          'What happens now. Projects a drag does not mention are kept, placed after the ones it does mention, in the order they were already in. Cloud storage has always behaved this way; local storage was the odd one out. The Dashboard now also refreshes itself after a reorder, so a project added in another tab appears instead of staying invisible until the next reload.',
          'Ordinary reordering is unchanged. When a drag covers every stored project \u2014 which is every ordinary drag in a single tab \u2014 the stored result is exactly what it was before.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'Archived projects stay hidden from the Dashboard by default, and reordering still works across the full list including them, so dragging while they are hidden leaves their position alone.',
        ],
      },
    ],
  },
  {
    version: '0.37.11',
    date: '2026-09-03',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Signing out while local data is uploading to the cloud can no longer delete the part that had not uploaded yet. This is a data-integrity guard, not a security fix, and the likelihood of anyone hitting it today is low \u2014 it needs cloud storage to be in use at all, the Settings page specifically, and an action taken inside a window a few seconds wide.',
          'What could happen. Switching from local to cloud storage marks the app as "cloud" the moment the upload starts, not when it finishes. Sign out during that window and the app checked whether the cloud held your data, saw the part that had already uploaded, concluded the local copy was redundant and removed it. Signing out then revoked access, the rest of the upload failed, and the app switched back to local storage \u2014 with the local copy already gone. Whatever had not yet uploaded existed in neither place. Settings and the team pool were never at risk; they upload first.',
          'Two guards, because one is not enough. The Sign out button on the Settings page is now disabled while an upload is running, matching the equivalent button in the Cloud Storage dialog, which has always been disabled. Separately, the sign-out cleanup itself now refuses to remove the local copy while an upload is in progress \u2014 which covers the case where no one clicked anything and a sign-in simply expired mid-upload. A button alone cannot cover that.',
          'The safe direction is unchanged and now has one more case. Sign-out only removes the local copy when it is certain the cloud already holds it. Every uncertain answer \u2014 a failed check, a timeout, an empty cloud, and now an upload still running \u2014 keeps the local copy. Leaving a redundant copy behind is harmless; removing the only copy is not.',
        ],
      },
    ],
  },
  {
    version: '0.37.10',
    date: '2026-09-03',
    sections: [
      {
        title: 'Added',
        items: [
          'The Team Pool list now shows, at a glance, which members have a role with no labor rate. Their role reads "Data Engineer (rate removed)" in amber. Until now this was only visible after clicking Edit on the member \u2014 which is exactly what nobody does when the list looks fine. A member in this state is costed at $0, so a project\u2019s forecast, variance and status colour can all be wrong with nothing on screen to explain it. Hovering the marker says so.',
          'Archived members are marked too. They still appear in saved reforecast scenarios and are still costed there, so an archived member with no rate matters just as much as an active one. Use "Show archived" to see them.',
          'Roles are matched exactly. A member holding "ba" is marked even when a rate named "BA" exists, because that is how costs are actually looked up.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'Nobody is marked while settings are still loading. The absence of a rate list means "not loaded yet", not "no rates exist" \u2014 marking everyone during that moment would be a false alarm on every member at once. An empty rate list, which does mean no rates exist, correctly marks everyone.',
          'The dashboard tiles, the project summary and the printed report are deliberately left unmarked; they show money rather than roles.',
        ],
      },
    ],
  },
  {
    version: '0.37.9',
    date: '2026-09-03',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Renaming a labor-rate role now updates the team members who hold it. Previously the rate row was renamed and every member holding the old name was left behind, pointing at a role that no longer had a rate. Their cost silently became $0, which moved the project\u2019s forecast, its variance and its status colour \u2014 with nothing on screen to say why. Renaming now moves the rate and the members together, and a message confirms how many were updated.',
          'Archived members are updated too, and the confirmation says how many of the total were archived. Archived members still appear in saved reforecast scenarios and are still costed there, so leaving them behind would have quietly broken historical scenarios while the active roster looked correct.',
          'Changing only the capitalisation of a role \u2014 "BA" to "ba" \u2014 also updates the members. Rates are matched exactly, so a change of case alone would have orphaned every holder just as a full rename did.',
          'Only exact matches are moved. If both "BA" and "ba" exist as separate roles, renaming one leaves the other alone.',
          'Deleting a labor rate now asks first, and says what it will cost. The confirmation states how many team members would be left with no rate at all. Where two rate rows share a name, deleting one correctly reports that nobody is affected.',
          'A double-click on a rate\u2019s Delete button no longer destroys two rates. Confirmed in a browser: with three rates, one double-click on the first row\u2019s Delete removed that row and the next one, which had never been clicked, and the loss survived a reload. The confirmation step closes it.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'If a rename cannot be saved, nothing is changed and the row stays open with the new name still typed, so a retry is one click. Renaming is also refused, with an explanation, if the rate list changed in another tab while the row was open \u2014 rather than renaming whichever row had moved into that position.',
        ],
      },
    ],
  },
  {
    version: '0.37.8',
    date: '2026-09-03',
    sections: [
      {
        title: 'Added',
        items: [
          'Internal groundwork for a fix to renaming a labor-rate role. Nothing about the app behaves differently in this release \u2014 no screen, number or saved file changes, and there is nothing to try out.',
          'The problem being prepared for. Renaming a role in the Labor Rate Table does not currently update the team members who hold that role. Those members are left pointing at a role that no longer has a rate, so their cost silently falls to zero and every figure derived from it moves. Fixing that means changing the rate list and the team list together.',
          'Why that needs new plumbing rather than just two saves. Saving them separately can lose the change entirely, with no error and no warning: leaving the Settings page within half a second of the rename means the next edit made anywhere in the team list is written from a copy taken before the rename, quietly overwriting it. This release adds a way to save both together as a single operation, so either the whole rename is stored or none of it is.',
          'A safeguard on the fields being saved. The list of fields the app is allowed to write when it saves settings is now checked when the app is built, rather than trusted. Dropping one used to be invisible \u2014 the field would simply stop being saved, with nothing reporting it. It is now refused before the app can be built at all.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'The new save operation has no user-facing entry point yet; the screen that will use it comes in the next release. It is deliberately shipped first so its safeguard is in place before anything depends on it.',
        ],
      },
    ],
  },
  {
    version: '0.37.7',
    date: '2026-09-03',
    sections: [
      {
        title: 'Added',
        items: [
          'A release step that had been enforced by nothing is now enforced by code. Release tooling only \u2014 no application code changed and nothing about how the app behaves is different. After a release is merged, the local copy of the project is supposed to be brought back into line with the copy on the server. Merging advances the server; it does not touch the local copy. If the local one is left behind, every report still reads as though the release arrived everywhere, and the next release is built on the wrong starting point. That step existed only as a line in a written checklist.',
          'Why nothing had caught it. Two mechanisms that look like they should have covered it could not. The release gate runs before a release is merged, so the condition it would be checking does not exist yet. The automated build cannot check it either, because it is a fact about the machine doing the release rather than about the project, and a fresh automated copy has no view of anyone\u2019s working copy. The gap was invisible rather than merely unaddressed.',
          'A check before the release. The gate now refuses to proceed if the local copy is behind the server, so a release is never cut on a stale starting point. No other check in the gate can see that, because they all read the files on disk, which look entirely correct. Being ahead is normal and is not reported \u2014 that is what the release itself is.',
          'A check after the release. A new command compares three sources \u2014 the local copy, the local record of the server, and the server\u2019s own answer \u2014 and reports which one disagrees. Three rather than two, because the first two can be stale together and agree with each other while both are wrong.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'The pre-release check deliberately does not require a clean working copy, and must not start to. It runs partway through a release, after the version and changelog edits are made and before they are committed, so uncommitted work is expected at that exact moment. Requiring cleanliness there would fail every release. That check belongs to the after-the-merge command, where it is correct.',
          'Both compare fingerprints rather than reading a command\u2019s own message. The step had once been reported as done elsewhere in the suite from the tail of a command whose informative line had been trimmed away, and a message saying everything was already current cannot distinguish a real check with nothing to do from no check at all.',
          'A failure to reach the server fails the pre-release check rather than skipping it. The comparison reads a local record of the server, so a swallowed error would compare that record with itself, agree, and read as a pass.',
          'The release script is shared byte-for-byte across the suite. It is deliberately the same file in every project so that none can quietly drift onto its own rules; this project now carries the same version as the rest.',
        ],
      },
    ],
  },
  {
    version: '0.37.6',
    date: '2026-09-03',
    sections: [
      {
        title: 'Fixed',
        items: [
          'A team member\u2019s role could be labelled \u201c(rate removed)\u201d when it had not been. On the Team Pool page, editing a member in the moment before your labor rates finished loading showed their role marked as though its rate had been deleted \u2014 the page waits for the team pool to load but not for the settings that hold the rates, so for that moment it had no rates to check against and treated \u201cnot loaded yet\u201d as \u201cno rate exists\u201d. Nothing was ever saved incorrectly; the label was wrong, not the data. The role selector now stays quiet until it actually knows, and still marks a role whose rate is genuinely gone.',
        ],
      },
    ],
  },
  {
    version: '0.37.5',
    date: '2026-09-03',
    sections: [
      {
        title: 'Fixed',
        items: [
          'A team member whose role has no labor rate is now marked in the allocation grid. The red \u201cRole not in labor rates\u201d marker previously appeared only for people imported from a resource plan carrying the placeholder role \u201cUnknown\u201d. If you deleted or renamed a labor rate that people were already assigned to, their cost quietly fell to $0 and the grid gave no sign at all \u2014 so the case you are most likely to cause was the one it could not show. Any member whose role has no matching rate is now marked, whatever the cause, and the marker clears again once you add a rate for that role. Nobody is marked while your settings are still loading.',
        ],
      },
    ],
  },
  {
    version: '0.37.4',
    date: '2026-09-03',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Two labor rates can no longer be given the same name. Renaming a role onto a name that already exists \u2014 or adding one \u2014 is now refused, with a message naming the rate it collides with, instead of quietly creating a second row with that name. Capitalisation is no longer a loophole: \u201cba\u201d is treated as the same role as \u201cBA\u201d. Rates you already have are left alone; the check applies when you add or rename one.',
          'Deleting a labor rate now deletes only the rate you clicked. When two rates shared a name, deleting either one destroyed both. The table then redrew showing the rate you had just deleted still sitting there and a different one gone, so the loss did not look like a loss until the page was reloaded.',
          'Editing a labor rate now opens only the row you clicked, and saving changes only that row. When two rates shared a name, clicking Edit on one opened both for editing, and a single Save rewrote both.',
          'A Save button in the rate table that cannot be used now says why. Clearing the role name, entering a negative rate, or typing a name that already exists left Save looking usable while clicking it did nothing at all.',
          'A team member whose labor rate was deleted no longer looks like they have no role. The Role dropdown appeared to be sitting on \u201cSelect role...\u201d while the member still held the deleted role underneath, so saving wrote it straight back. The dropdown now shows the missing role by name, marked \u201c(rate removed)\u201d, so it is clear what has to be re-picked.',
        ],
      },
    ],
  },
  {
    version: '0.37.3',
    date: '2026-08-27',
    sections: [
      {
        title: 'Fixed',
        items: [
          'The changelog no longer tells you that a cloud saving failure never happened. The v0.34.0 entry said that creating a project in cloud mode was never broken while one field was missing from the shared security rules, and gave a reason: a field explicitly set to “no value” supposedly did not count towards the rules’ field check. That reason is wrong. It has since been tested directly against Firestore’s own rules engine, with controls in both directions, and a field explicitly set to “no value” does count — so the check rejected the write. Between 3 June 2026, when project colours shipped, and 16 July 2026, when the rules were corrected, creating and saving projects in cloud mode were rejected.',
          'Cloud storage is used by almost nobody here and no report was ever received, so whether this reached a real user is unknown. That is stated as unknown rather than as no harm, which is the mistake the original entry made.',
          'The v0.34.0 entry has been corrected here and in CHANGELOG.md. The original wording is quoted inside each correction rather than deleted, so a reader who saw the old claim can see exactly what changed and when.',
        ],
      },
      {
        title: 'Note',
        items: [
          'Documentation only. No application code changed and nothing about how the app behaves is different.',
          'The same false explanation was also written into the shared SPERT Firestore rules file, which is not part of this project. It is being corrected separately.',
        ],
      },
    ],
  },
  {
    version: '0.37.2',
    date: '2026-08-22',
    sections: [
      {
        title: 'Fixed',
        items: [
          'The mutation-testing safety check no longer passes the run it exists to catch. Mutation testing makes small deliberate changes to the code and asks whether any test notices, and a wrapper around it exists to refuse a run that produced no real results but reports a clean-looking one. That wrapper counted "no test reaches this code" as a real result, so a run in which every single change went unchecked — scoring zero per cent, with nothing actually tested — was reported as having produced real verdicts. The precise failure it was written to prevent, surviving inside it.',
          'The fix separates two questions that had been sharing one sum. Whether a change was left unchecked is a real fact about the code and still counts towards the score exactly as before; whether the suite ever ran at all is a different question, and an unchecked change is silence rather than evidence. Only the second question changed, and one line of running code differs.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'The note explaining it now names no cause, deliberately. The suite’s records blamed one specific misconfiguration for the all-unchecked state. Five attempts were made to produce that state on purpose across two sibling projects, including the one where the misconfiguration should do the most damage, and none of them produced it. A note explaining a fault by pointing at one cause stops being true when the cause changes; a note describing what is being refused does not.',
        ],
      },
      {
        title: 'Note',
        items: [
          'Development tooling only. No application code changed and nothing about how the app behaves is different.',
          'This project’s stored measurement is not evidence for this change. The case the change had to leave alone is a run containing some unchecked code, and this project’s stored measurement contains none — so it passes identically under the old logic and the new and cannot tell them apart. Two of the four projects provide that evidence; this is not one of them.',
        ],
      },
    ],
  },
  {
    version: '0.37.1',
    date: '2026-08-22',
    sections: [
      {
        title: 'Fixed',
        items: [
          'The shared release-checking script no longer says there is no automated checking. That script is deliberately the same file in all nine SPERT® Suite projects, and the note at the top of it said there was no automated checking anywhere in the suite — that a green tick on a proposed change meant only that a preview copy had been built, and that nothing ran the tests. That has not been true since the script existed. Automated checking runs on every one of the nine projects, on every proposed change and on every merge, and what it runs is this very script.',
          'The statement did not go out of date — it was untrue on the day it was written. The same set of edits that added the script also switched the automated checking on, so the file contradicted a change sitting beside it. That distinction decides the remedy: a statement that decays can be helped by writing down when it was made; a statement that was never true cannot. What went wrong was that a claim about the projects was written into an explanation without being checked against them, and an explanation is read as background rather than as an assertion somebody has to verify.',
        ],
      },
      {
        title: 'Added',
        items: [
          'A note that automated checking and a check run by hand are complementary rather than ranked. The automated one works from a clean copy, so it catches anything that quietly depends on a file existing only on the author’s own machine; but it also has less of the project to look at, so certain checks step aside there and only a hand-run finds what those cover.',
          'A note explaining how the code-style step is judged. That step compares the number of reported issues against an agreed figure instead of reading pass or fail, and it does so for opposite reasons in different projects: in most of them the step reports failure at the agreed figure, so reading pass-or-fail would be too strict; in one it reports success at the agreed figure, so reading pass-or-fail would be too lenient and would let new issues through unnoticed. One mechanism, two reasons. The note also warns that the figure counts every kind of issue rather than the one kind a project set it for, and that when it reaches zero the setting must be removed rather than set to zero — at zero the tool prints no count at all, and the step then fails asking for a number that was never printed.',
        ],
      },
      {
        title: 'Note',
        items: [
          'Development and release tooling only. No application code changed and nothing about how the app behaves is different.',
        ],
      },
    ],
  },
  {
    version: '0.37.0',
    date: '2026-08-20',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Cloud storage did not actually store anything in the cloud after the first page load \u2014 and the app said it did. Turning cloud storage on worked for as long as you stayed on the page. From the next page load onward, everything you did was saved to this browser instead, while the cloud badge in the top bar still showed cloud storage as active. Nothing failed, nothing was reported, and the work looked saved because it was saved \u2014 to the wrong place. Projects created or edited after that point never reached the cloud, so they would not appear on another device and were not backed up.',
          'Signing out could then delete the local copy. When you signed out of cloud storage, the app cleared this browser\u2019s copy of your work on the reasonable assumption that the cloud already had it. Because of the fault above, sometimes it did not. Sign-out now checks that your work really is in the cloud before clearing anything local, and simply skips the clean-up if it cannot confirm it. Leaving a stale copy behind is harmless; deleting the only copy is not.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'The fix removes the pattern that allowed this, rather than patching the symptom. Which storage the app uses is no longer a setting recorded in one place and a decision made separately somewhere else \u2014 it is now worked out directly from whether you are signed in and which mode you chose, in one place, every time. The practical consequence is that the app can no longer display one storage mode while using another, and a test can now ask which storage is in use and get an answer. That test did not exist before, and could not have been written.',
        ],
      },
      {
        title: 'Note',
        items: [
          'This affected cloud storage only. If you use MyScrumBudget without signing in \u2014 the default \u2014 nothing was ever at risk and nothing about your data changes.',
        ],
      },
    ],
  },
  {
    version: '0.36.16',
    date: '2026-08-19',
    sections: [
      {
        title: 'Changed',
        items: [
          'Microsoft sign-in now requires a work or school account. Personal Microsoft accounts \u2014 outlook.com, hotmail.com, live.com \u2014 are no longer accepted, and are refused at the sign-in screen before any password is entered. Microsoft itself enforces this, not the app. The change was made for institutions evaluating the Suite, who reasonably expect \u201Csign in with Microsoft\u201D to mean an organisational account rather than any account at all.',
          'Nothing changes for personal use \u2014 sign in with Google instead. Google still accepts personal accounts, so anyone can still enable cloud storage. The cloud storage window and the Settings page now say so, rather than letting you choose Microsoft and discover the restriction from an error message.',
        ],
      },
    ],
  },
  {
    version: '0.36.15',
    date: '2026-08-17',
    sections: [
      {
        title: 'Changed',
        items: [
          'Comments only \u2014 nothing about the app changed, and no code runs differently.',
          'A note in this project\u2019s build-check configuration stated that two sibling projects had been verified as free of type errors, including in their test files, and so did not need the extra check this project carries. That was tested and holds for only one of the two: the check the claim rested on cannot see test files at all, so it reported success without ever examining them. The note now records what was measured, where, on what date, and with which command.',
        ],
      },
    ],
  },
  {
    version: '0.36.14',
    date: '2026-08-16',
    sections: [
      {
        title: 'Changed',
        items: [
          'Comments only \u2014 nothing about the app changed, and no code runs differently.',
          'Two files that handle signing in and accepting a project invitation now carry a written note explaining that they were deliberately left without tests, what was measured before that decision was taken, and on what date. The note is there so the next person to look does not have to re-measure to find out whether it was a considered choice or an oversight. It was a considered choice.',
          'This closes the maintenance run that began at v0.35.1 \u2014 a stretch of releases spent on tests, measurement and internal safeguards rather than features. Across it the app gained no new capability and changed no stored data. What it gained is roughly three hundred additional tests, checks the compiler now performs before a build can succeed, and a written record beside several decisions that were previously only implicit. Normal feature work resumes after this.',
        ],
      },
    ],
  },
  {
    version: '0.36.13',
    date: '2026-08-16',
    sections: [
      {
        title: 'Changed',
        items: [
          'Mostly tests, plus three lines of dead code removed \u2014 so not tests-only, though nothing you can see behaves differently.',
          'The project Sharing panel \u2014 where you invite collaborators by email, see who has access, and resend or revoke pending invitations \u2014 had no tests at all. It is the largest untested file left in the project, and it now has seventeen.',
          'Some of what those tests hold in place: only the project owner sees the panel; a failed load shows an error message rather than silently hiding it; the collaborator list excludes the owner from its Remove controls; a pending invitation resent five times shows its Resend button disabled; and removing or revoking always asks for confirmation first.',
          'A correction to what v0.36.11 told you. That release said an over-length email address is shown as Invalid and \u201cthe box keeps its contents so you can correct it\u201d. That is true only when nothing else in the box was valid. If you paste one over-length address alongside several good ones, the good ones are sent and the box is cleared \u2014 the over-length address remains visible as an amber Invalid chip, but its text is gone from the box. Both behaviours are now tested; the earlier entry is left as written, since shipped release notes are annotated rather than rewritten.',
          'The dead code: a leftover import and an unreachable line, along with a comment referring to a file deleted back in v0.28.2.',
        ],
      },
    ],
  },
  {
    version: '0.36.12',
    date: '2026-08-16',
    sections: [
      {
        title: 'Changed',
        items: [
          'Tests only. Nothing in the app itself changed \u2014 it behaves identically to v0.36.11.',
          'The code that reads and writes your data when cloud storage is switched on had no tests at all. It has thirty now. This is the layer that saves a project to the cloud, reads it back, creates a new one, imports a whole workspace, and deletes things. Every one of its twenty-one functions had never been executed by a test \u2014 while also being simple enough, function by function, that the project\u2019s complexity checker had nothing to say about it. It was invisible to both automated checks, which is a large part of why it needed doing by hand.',
          'A save writes exactly nine fields and deliberately leaves seven others alone \u2014 ownership, creation date, ordering and similar. That omission is what lets the import feature replace a project\u2019s contents without stealing its ownership, and nothing was checking it.',
          'Clearing a project\u2019s colour or un-archiving it has to write an explicit \u201cempty\u201d rather than simply omitting the field, or the old value survives in the cloud. Now tested in both directions. Reading a project back drops the cloud-only bookkeeping and restores cleared values as genuinely absent rather than as empty ones.',
          'A settings record saved before v0.27.0 is missing the violet threshold. It gets filled in from defaults while keeping whatever you had customised \u2014 a real bug fixed in v0.27.0 that now has a test. The three neighbouring fields that look like they have the same bug do not, for a reason now written down, so nobody \u201cfixes\u201d them into a genuine one.',
          'One known rough edge is now documented rather than repaired: importing a whole workspace into the cloud resets each project\u2019s creation date and ordering. That was already on the tech-debt list. The test asserts the current behaviour in a form that will fail \u2014 correctly \u2014 on the day someone fixes it, rather than in a form that would have to be rewritten.',
        ],
      },
    ],
  },
  {
    version: '0.36.11',
    date: '2026-08-16',
    sections: [
      {
        title: 'Changed',
        items: [
          'Behaviour change on the bulk-invite email box. When you paste a list of addresses into the project Sharing box, any single address longer than 320 characters is now shown as Invalid (the amber chip) instead of being accepted. It is not discarded — it stays visible with the rest, and the box keeps its contents so you can correct it. Previously such an address was accepted and sent onward.',
          '320 is deliberately generous: the email standard caps a whole address at 254 characters, and 320 is the loosest figure the standard can be read to allow, so nothing a mail system would consider legal is rejected. What happens to an over-length address once it leaves this app was not verifiable from this codebase — the sending step runs in a separate service — so this release makes no claim about that, only that such an address is beyond the standard\u2019s maximum and you now see the problem when you paste rather than after you send.',
          'The performance part, severity LOW. The pattern used to check an address had a worst case taking about a second on a single 64 KB pasted token, which would briefly freeze the tab. It is low severity and not a vulnerability fix: the input is your own paste, it stays in your own browser tab, and there is no remote or cross-user path to it. The length check bounds it — at the cap the worst case is around a thirty-thousandth of that.',
          'Also corrected: a comment in that file referred to a companion pattern deleted in v0.28.2. And two similar-looking patterns used to build export filenames were examined and left alone, with the reasoning recorded beside them — they are safe because of the order the replacements run in, not because the pattern is inherently safe, which matters if it is ever reused.',
        ],
      },
    ],
  },
  {
    version: '0.36.10',
    date: '2026-08-16',
    sections: [
      {
        title: 'Changed',
        items: [
          'Compile-time safeguards only — no runtime behaviour change and no data-model change. The app does exactly what it did in v0.36.9, and the cloud sync path was verified to produce byte-identical results before and after.',
          'This is the first release in this maintenance run to touch code the app actually runs, so it is worth being precise: three checks were added that the TypeScript compiler evaluates before the app is ever built. Nothing was added to the running program.',
          'The project record stored in the cloud is described a second time, by hand, separately from the one the app uses internally. Nothing connected the two, so adding a field to a project could leave the cloud copy quietly short — and every place that writes to the cloud would still compile, because each is checked against the hand-written copy rather than the real thing. Not hypothetical: the tile colour added in v0.33.0 went missing from imports for seven releases before anyone noticed.',
          'Adding a field already produced one compiler error, in the import sanitiser, naming the field. What it did not do is mention the cloud, so it was possible to satisfy it and stop. There are now three errors at three layers, each naming the missing field: the internal-to-cloud mapping, the list of fields a save writes, and — the one nothing on the writing side could ever catch — the step that reads a cloud record back into the app. A field can be written correctly by every save and still never appear on screen, and no test that runs without the cloud would notice.',
          'Two other ways of writing the first check were measured and rejected. One produced an error that never named the missing field. The other was silent: it looked like the stronger form and quietly accepted exactly the case the check exists to catch.',
          'Equivalence was proven rather than reasoned about — the order of fields sent on a save, and a fully populated cloud record read back including the cleared-value cases, were captured before and after and compared. Identical.',
        ],
      },
    ],
  },
  {
    version: '0.36.9',
    date: '2026-08-15',
    sections: [
      {
        title: 'Changed',
        items: [
          'Tests only. Nothing in the app itself changed — it behaves identically to v0.36.8.',
          'A large group of tests that appeared to cover the reforecast logic were testing copies of it instead. Fifty-eight tests carried the name of the code that creates, switches, deletes and edits reforecasts; four of them actually ran that code. The other fifty-four ran hand-written imitations kept inside the test files, and passed whether or not the real code worked.',
          'The more serious problem is that the imitations had fallen out of date. When you copy a reforecast, it takes its start and finish dates from the reforecast you copied — true since v0.29.1. The imitation still took them from the project, the way the app worked ten releases earlier, and it also failed to carry across the actuals cutoff date and the month-by-month cost breakdown. Those tests were not merely silent about the real behaviour; they quietly insisted on behaviour the app had abandoned, and anyone reconciling the code to them would have undone the newer, correct version.',
          'One test file was headed "B1 regression coverage" and pinned a named, already-fixed bug against a copy of the very code that had contained the bug. Removing the fix from the real code did not fail it.',
          'All thirteen imitations across three files are gone, replaced by tests that drive the real code. Removing that fix now does fail the regression test, and rewiring the team logic so it edits every reforecast instead of the active one now fails three tests — neither of which was possible before.',
          'A further set of operations that had never been tested at all is now covered: the allocation grid’s write path, the two timeline-commit paths, and both halves of the actuals-cutoff behaviour. The reforecast test file is 109 lines shorter than it was — the imitations leaving.',
        ],
      },
    ],
  },
  {
    version: '0.36.8',
    date: '2026-08-15',
    sections: [
      {
        title: 'Changed',
        items: [
          'Tests only. Nothing in the app itself changed — it behaves identically to v0.36.7.',
          'Two checks that run on every file you import turned out never to have been tested. Both are now.',
          'The first concerns the Charter Budget. When you import a file, the app verifies that the five risk-profile answers it carries — project type, requirements clarity, team experience, organisational change, integration complexity — along with the chosen distribution, are all values it recognises. There are twenty-one such values, and only six had ever appeared in a test. If any of the other fifteen had been lost or mistyped, a perfectly valid saved file would have been rejected on import and the charter budget inside it silently dropped. All twenty-one are now checked, and the full list is written out so that adding a new option without a matching check fails immediately.',
          'Worth noting why those tests take the shape they do: a test confirming a bad value is rejected still passes if a good value has gone missing from the list. Only a test confirming each good value is accepted can catch that, so there is now one per value.',
          'The second concerns holidays. The check that validates each holiday entry in an imported file had never run at all — not once, in any test. Every existing test happened to supply a file with an empty holiday list, so the check was reachable but never reached. It is now tested one branch at a time, including a name made only of spaces, a date that looks right but does not exist on the calendar, and a faulty entry sitting second in the list rather than first.',
          'Each new test was verified by deliberately breaking the corresponding check and confirming the right test — and only the right test — failed. No production code changed: the file containing both validators is byte-for-byte identical to v0.36.7.',
        ],
      },
    ],
  },
  {
    version: '0.36.7',
    date: '2026-08-14',
    sections: [
      {
        title: 'Changed',
        items: [
          'Internal restructuring and tests. Nothing in the app itself changed — the chart concerned draws exactly as before.',
          'The small distribution chart in the Charter Budget panel had no tests, and could not have had useful ones in the form it was in. It is drawn onto a canvas and the drawing code returns nothing, so there is no result to inspect; the testing environment used here cannot produce a canvas at all. A test that simply called the drawing function would have run three lines, stopped, passed, and reported the file as better tested while checking nothing. That is worse than no test, because it removes the appearance of a gap without removing the gap.',
          'The fix was to separate the decisions from the drawing. Two pieces were lifted out: the one that works out how wide the chart’s horizontal axis must be, and the one that computes the curve’s height at a given point. Those are where the judgement calls live — how far past the expected cost to extend the axis for each distribution shape, how to handle a spread wide enough that the curve would otherwise run into negative money, and how much room to leave so the confidence-level marker is never flush against the edge.',
          'Twenty-three tests now cover those decisions. They check properties rather than specific numbers — where the curve peaks, whether it is symmetric, which regions are exactly zero — because the curve is drawn for its shape and its absolute height is deliberately arbitrary. Checking specific heights would have failed against perfectly correct code.',
          'The restructuring was verified to change nothing: the complete sequence of drawing instructions was recorded before and after, across five chart configurations, and compared instruction by instruction. All 2,014 were identical.',
          'One side effect: the drawing function is no longer flagged as too complicated to follow, so the project’s accepted count of such functions falls from fourteen to thirteen.',
        ],
      },
    ],
  },
  {
    version: '0.36.6',
    date: '2026-08-14',
    sections: [
      {
        title: 'Changed',
        items: [
          'Tests only. Nothing in the app itself changed — it behaves identically to v0.36.5.',
          'The step that merges an imported file into your existing data is now fully covered by tests. This is the code that decides, project by project, whether an import adds something new, replaces something you already have, or leaves it alone — and being wrong there means silently losing or overwriting work. It was the most intricate single function in the project and the least completely tested of the ones that matter.',
          'The largest gap was that every existing test ran against local browser storage. The cloud path was untested end to end, including the step that assigns a fresh identifier to each imported project before saving — a step that exists because an imported project may carry an identifier already belonging to someone else’s project in the cloud. Both modes are now tested, and tested against each other, so the difference between them is pinned rather than assumed.',
          'Also newly covered: what happens when the project an import means to replace has been deleted or renamed by someone else in the meantime, when a different project has since taken the name, when saving the team pool or settings fails, and when a failure arrives in an unexpected form. Several of these paths end in a deliberate decision to add rather than replace — protecting an unrelated project from being overwritten — and none had been exercised.',
          'A decision was also recorded not to split this function into smaller pieces. The tests are now strong enough that restructuring it would be safe, which was the open question; the reason for leaving it alone is that every way of splitting it produces a new piece nearly as complicated as the original. That reasoning, and the measurements behind it, now sit alongside the code.',
        ],
      },
    ],
  },
  {
    version: '0.36.5',
    date: '2026-08-14',
    sections: [
      {
        title: 'Changed',
        items: [
          'Tests only. Nothing in the app itself changed — it behaves identically to v0.36.4.',
          'The part of the app that receives changes from the cloud now has tests. It had none at all. When Cloud Storage is switched on, the app listens for changes made elsewhere — another tab, another machine, or someone the project is shared with — and reloads the affected data. That layer had never been exercised by a single test, despite being where several past defects have lived.',
          'Four behaviours are now pinned. Changes the app itself just made are recognised as its own and ignored, rather than treated as news from elsewhere and reloaded in a loop. A change to settings reloads both settings and the team pool, because the two are stored together. When access to a project is withdrawn — a share revoked, or a sign-out elsewhere — the affected data is dropped from view deliberately and without an error message, since the person concerned generally caused it. And a genuine connection failure produces exactly one warning rather than two, even though there are two listeners that can fail at once.',
          'Two of the checks pinned here come from an earlier security review: when a listener fails, the message written to the browser’s developer console contains only an error code, never the underlying details, which can carry project identifiers. That was previously guaranteed by nothing but the code itself.',
          'Also recorded, without changing behaviour: the listening layer is set up when the signed-in user changes, and reads the storage mode at that moment. Switching between local and cloud storage without signing in or out therefore relies on the app reloading the page to reattach the listeners — which it does today. The code now says so, and says what would need to change if that reload ever went away.',
        ],
      },
    ],
  },
  {
    version: '0.36.4',
    date: '2026-08-14',
    sections: [
      {
        title: 'Changed',
        items: [
          'Tests only. Nothing in the app itself changed — it behaves identically to v0.36.3.',
          'Two safety checks that had never been tried are now tried. An audit several releases ago added a set of defensive checks across the app; a review of all seventeen found that eleven had never actually run. Two of those were worth fixing immediately, for opposite reasons.',
          'The first limits how long a name or role may be in an imported spreadsheet, so a deliberately malformed file is rejected cleanly at import rather than failing later with an unhelpful message. It is consulted on every row of every import — twenty times over in the tests alone — and had never once rejected anything, because no test supplied an over-long value. Being consulted constantly is what made it invisible: by the usual measure the code looked thoroughly tested.',
          'The second keeps the contents of a failed save out of the browser console, so a project’s team details cannot end up in a log. The line carrying that guarantee had never executed, because no test had ever made a save fail — in a file where the usual measure reported most of the code as exercised.',
          'Both are now covered, including the exact boundary cases, so a future change that weakens either would be caught. Neither check was altered; only tested. Nine of the eleven remain unexercised and are recorded for later — most sit in two parts of the app with no tests at all, which is a larger piece of work than this one.',
        ],
      },
    ],
  },
  {
    version: '0.36.3',
    date: '2026-08-14',
    sections: [
      {
        title: 'Changed',
        items: [
          'Internal record-keeping only. Nothing in the app itself changed — it behaves identically to v0.36.2.',
          'A decision NOT to restructure the spreadsheet import, and the measurement behind it. The function that reads an uploaded resource-plan spreadsheet is the most intricate single piece of code in the project by some distance, and an obvious candidate for being broken into smaller parts. This release deliberately does not do that — because the tests around it turned out not to be strong enough to make the move safely.',
          'The distinction matters: a test can run a line of code without checking that the line is right. Measuring the second thing rather than the first showed that around a third of deliberate changes to this function go unnoticed by the tests, despite nearly ninety per cent of its branches being exercised. Restructuring code whose tests do not pin down its behaviour is how a rewrite quietly changes what the software does, so the order has been reversed: strengthen the tests first, then revisit the structure.',
          'The standard the decision was measured against was written down before the measurement was taken, rather than chosen afterwards to fit it. That reasoning now sits alongside the code, with the specific gaps to close and the shape the restructuring should take once it is safe — including that the obvious split would create a new piece almost as intricate as the problem it solves.',
          'One gap found along the way is worth naming: the limits on how long a name or role may be in an imported spreadsheet, added as a security measure, have never been exercised by any test.',
        ],
      },
    ],
  },
  {
    version: '0.36.2',
    date: '2026-08-14',
    sections: [
      {
        title: 'Fixed',
        items: [
          'The first-visit notice about the Terms of Service was causing an error on every page load, for every visitor who had not yet dismissed it. Nothing looked wrong on screen — the browser recovered silently by discarding the page it received from the server and rebuilding it — but it was a genuine error on every load, and that rebuild is wasted work on the very first impression of the app.',
          'The cause: the notice decided whether to show itself by reading this browser’s stored settings while the page was still being assembled. The server has no access to those settings and concluded the notice should be hidden; the browser read them and concluded it should be shown. The two disagreeing about what the page contains is exactly the condition browsers report as an error. The notice now starts hidden everywhere and decides whether to appear immediately afterwards, once the page has settled — which is how its sibling notice, the one about data living only in this browser, has worked since v0.21.6.',
          'That sibling is why this is worth explaining. It had the identical bug, fixed fifteen releases ago. This one was missed because the comment above the faulty code asserted it was safe, so every later reader — including whoever fixed the sibling — had been told there was nothing to look at. The comment now records why the pattern is unsafe instead of claiming it is fine.',
          'Every other place in the app that reads stored settings this way was then checked rather than assumed. All of them sit inside a part of the app that does not render until the page has settled, so none can produce this error. One — the Dashboard’s check for whether labor rates have been reviewed — is safe because of where it sits rather than how it is written, and now says so, along with what would make it unsafe again.',
        ],
      },
    ],
  },
  {
    version: '0.36.1',
    date: '2026-08-14',
    sections: [
      {
        title: 'Changed',
        items: [
          'Tests only. Nothing in the app itself changed — it behaves identically to v0.36.0.',
          'The Dashboard now has tests. It did not have any — and it was the largest untested surface in the project as well as the most frequently changed, edited seventeen times while nothing checked that any of those edits left it working. The whole page-level layer of the app, the screens themselves as opposed to the pieces they are assembled from, had no tests at all.',
          'The most valuable of the new tests protects against silent data loss. Archived projects are hidden from the Dashboard, and dragging a card to reorder it rewrites the saved list of projects. If the reordering were ever wired to the visible cards rather than to every project, dragging one card would permanently delete every hidden archived project — no error, nothing on screen, the projects simply gone at the next save. That risk was previously guarded only by a written warning in the code; it is now guarded by a test, confirmed to fail when the mistake is deliberately introduced.',
          'The remaining tests pin the behaviours a future change is most likely to break by accident: archived projects stay hidden until asked for, archiving your last project shows an “all projects are archived” message rather than resurrecting the first-run setup guide, and deleting a project asks first and does nothing if you decline.',
        ],
      },
    ],
  },
  {
    version: '0.36.0',
    date: '2026-08-14',
    sections: [
      {
        title: 'Added',
        items: [
          'Testing tools only. Nothing in the app itself changed — it behaves identically to v0.35.2.',
          'The project can now check whether its tests would actually notice a mistake. Test coverage answers a narrower question than it appears to: it reports which lines ran, not whether anything checked the result. A test that calls a function and inspects nothing counts exactly the same as one that verifies every number it returns.',
          'Mutation testing asks the harder question directly — it makes small deliberate changes to the code, one at a time, and re-runs the tests. Any change the tests fail to complain about is a change that could be made by accident and shipped unnoticed.',
          'That distinction mattered immediately: the file computing project metrics has every line and branch covered, and still failed to notice when the sort was removed from the list of active months. The tests checked which months came back, never in what order.',
          'The calculation engine now has a recorded baseline of 88.8%. Two files with complete line coverage were found to be leaking, and one — the statistical helpers behind the Charter Budget — had no tests of its own at all, so both of its extreme-value branches had never once run. It has proper tests now, which is what moved the engine’s figure up from 73.6%.',
          'The same tooling was pointed once at the import checks tightened in the previous release, to confirm that work was real rather than merely present. All two hundred deliberate changes to that area were caught, after one gap was found and closed: a check on month formats could be loosened to accept text in front of the date, and nothing objected.',
          'This is deliberately a recorded measurement rather than a release requirement — it takes minutes to run and is not part of the release checks. The runner refuses to report a result when a run fails to start, because a run that never starts finds no problems and looks exactly like a run where nothing is wrong.',
        ],
      },
    ],
  },
  {
    version: '0.35.2',
    date: '2026-08-14',
    sections: [
      {
        title: 'Changed',
        items: [
          'Internal safeguards only. Nothing in the app itself changed — it behaves identically to v0.35.1.',
          'Two protections around importing a project file, both covering the same weakness: checks that existed but had never been shown to work.',
          'When a file is imported, every field of every reforecast is checked — dates are real dates, costs are not negative, an end date is not before its start date. Those checks were written, but almost none had ever been observed rejecting anything: of the twenty-three ways a reforecast can be refused, twenty had never once been triggered in testing. Four further checks — covering staffing assignments, monthly allocations, productivity windows and recorded historical costs — had never run at all, because every test file happened to leave those lists empty.',
          'A check that has never rejected anything is indistinguishable from one that cannot. Sixty-three tests now drive each one, starting from the rejection rather than the acceptance, so a check that stopped working would be noticed.',
          'The second protection covers a mistake that has already happened once. Imported files are rebuilt field by field from a list of permitted fields, so nothing unexpected can be smuggled in — but if a new field is added to the app and nobody adds it to that list, the field is silently discarded on every import. That is what happened to project tile colour, quietly dropped from every imported file for seven releases across six weeks. The list is now derived from the field names themselves, so leaving one out stops the build and names the missing field instead of failing silently. Both failure modes were deliberately triggered to confirm the protection fires before it was relied on.',
          'One function here is more intricate than the project’s complexity limit allows. It was measured rather than assumed, and deliberately left alone: the obvious way to break it up would scatter a single readable checklist across several places without making it simpler. The reasoning is recorded alongside the code, and the function is fully covered by the new tests instead.',
        ],
      },
    ],
  },
  {
    version: '0.35.1',
    date: '2026-08-13',
    sections: [
      {
        title: 'Changed',
        items: [
          'Tooling only. Nothing in the app itself changed — it behaves identically to v0.35.0.',
          'The tool that measures how much of the code the tests actually run is now declared as part of the project. It had been in use without ever being written down: the measurements it produced were real, but they relied on a package that happened to be sitting on one machine and was recorded nowhere.',
          'A fresh copy of this project would not have had it, and a routine clean reinstall would have quietly removed it. A measurement nobody else can repeat is not much better than no measurement at all — and this one was being used to decide which parts of the code to work on next.',
          'Declaring it fixes that: a clean copy now installs the tool along with everything else, so the coverage figures can be checked rather than taken on trust. Verified the only way worth trusting — by deleting every installed package, reinstalling from the recorded list alone, and confirming the measurement came back identical.',
          'The package is version-matched to the test runner already in use and has been published for 113 days, comfortably clear of this project’s 60-day waiting period before a new dependency is adopted. Nothing else moved: eleven supporting packages were added, none removed, and no existing package changed version.',
        ],
      },
    ],
  },
  {
    version: '0.35.0',
    date: '2026-08-13',
    sections: [
      {
        title: 'Added',
        items: [
          'Tooling only. Nothing in the app itself changed — it behaves identically to v0.34.9.',
          'The release checks now measure how hard each function in the code is to follow, and refuse a release that makes it harder. The measure is cognitive complexity: roughly, how much you have to hold in your head at once to be sure what a piece of code does. Every branch, loop and nested condition adds to it, and code nested inside other code counts for more than the same logic laid out flat.',
          'Fourteen functions currently score above the limit of fifteen. That number is recorded as the accepted starting point — a baseline, not a list of faults. None of those functions changed in this release, and the goal is not to drive the count to zero: some are complicated because the thing they do is complicated, and simplifying them for the sake of the number would be a poor trade.',
          'The check refuses a release that introduces a fifteenth, and equally refuses one where the count falls to thirteen without the recorded baseline being updated in the same change — otherwise a function that was quietly relocated rather than genuinely simplified would read as progress. Both directions were deliberately triggered and confirmed to fail before the check was trusted.',
          'A new command reports the score for every function in a file rather than only those over the limit, and can estimate what a block of code would score if it were lifted out into a function of its own — so a decision to split something up, or to leave it alone, can be made before any code moves.',
        ],
      },
    ],
  },
  {
    version: '0.34.9',
    date: '2026-08-02',
    sections: [
      {
        title: 'Changed',
        items: [
          'Licensing only. Nothing in the app itself changed — it behaves identically to v0.34.8.',
          'The conditions attached to this project’s licence now number six rather than four, and each follows the wording of the standard licence itself rather than paraphrasing it. What the licence permits is unchanged: anyone may still use, study, modify and share this software freely. The wording matters because the standard licence lets whoever receives the software delete any added condition that strays outside the short list it allows.',
          'Two conditions are new. The author’s name may not be used to endorse or promote a product built from this software without permission — the project’s trademarks are protected whether the licence mentions them or not, but a personal name has no such protection. And anyone who resells this software with a warranty or support contract of their own covers any liability those promises impose on the original author.',
          'The condition covering on-screen credit was rewritten. It used to require any modified version with a user interface to display a notice; the standard licence permits requiring that existing notices be preserved, not that new ones be created. It now requires that where a modified version already shows legal notices, the original author’s name is kept among them.',
          'Two smaller changes: a modified version may no longer misrepresent where this software came from, and the trademark condition now says plainly that naming this project to describe honestly what a fork was derived from is not itself prohibited, provided it does not suggest this project endorses the result.',
        ],
      },
    ],
  },
  {
    version: '0.34.8',
    date: '2026-07-31',
    sections: [
      {
        title: 'Changed',
        items: [
          'Tooling only. Nothing in the app itself changed — it behaves identically to v0.34.7.',
          'The release checks can now be told about every copy of a changelog a project keeps, rather than just one. This project keeps two: the file alongside the source, and this version history inside the app. The new check on this one is deliberately redundant with the existing test that refuses a release where any version is missing from either side — that test remains the stronger guard, and both are kept.',
        ],
      },
    ],
  },
  {
    version: '0.34.7',
    date: '2026-07-31',
    sections: [
      {
        title: 'Changed',
        items: [
          'Tooling only. Nothing in the app itself changed — it behaves identically to v0.34.6.',
          'The automated release checks now read the Node version this repository pins, from the file kept alongside the source, rather than a version written directly into the checks themselves. The two were free to disagree.',
        ],
      },
    ],
  },
  {
    version: '0.34.6',
    date: '2026-07-31',
    sections: [
      {
        title: 'Changed',
        items: [
          'Record-keeping only. Nothing in the app itself changed — it behaves identically to v0.34.5.',
          'The last five releases that were listed here in the app but missing from the changelog file kept alongside the source code — v0.18.6, v0.18.7, v0.18.8, v0.20.0 and v0.28.0 — have now been copied across. The two records are complete and identical for the first time, covering all 84 releases back to v0.1.0.',
        ],
      },
    ],
  },
  {
    version: '0.34.5',
    date: '2026-07-31',
    sections: [
      {
        title: 'Changed',
        items: [
          'Record-keeping only. Nothing in the app itself changed — it behaves identically to v0.34.4.',
          'Sixteen releases from earlier this year — v0.6.0 through v0.16.3 — have always been listed here in the app, but had never been written into the changelog file kept alongside the source code. They have now been copied across word for word, so both records tell the same story. Five older releases are still outstanding; they are tracked automatically, so they cannot quietly be forgotten.',
        ],
      },
    ],
  },
  {
    version: '0.34.4',
    date: '2026-07-30',
    sections: [
      {
        title: 'Fixed',
        items: [
          'A group of tests were not actually checking what they claimed to. Six mock declarations used a form that a recent testing-library upgrade had replaced, and under the old form those mocks quietly accepted any value at all — so the checks around them were passing regardless of what was passed in. The declarations are corrected and every test still passes; this changes what is verified, not how the app behaves.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Release-process work only. Nothing in the app itself changed — it behaves identically to v0.34.3.',
          'Every proposed change is now checked automatically before it can be merged: the full test suite, the linter, a type check, a production build, and a check that the version number agrees everywhere it appears. This is the first automated checking this project has ever had — previously a green checkmark meant only that a preview had been built, not that the 1,163 tests had been run, because nothing ran them.',
          'The type check runs separately from the build on purpose, because the build only checks the code that ships and skips test files. That gap is exactly where the mock problem above had been hiding.',
          'Added automatic checks that this changelog stays consistent with the copy kept in the repository, that the license file still matches the canonical copy shared across the suite, and that every file the app links to actually exists.',
        ],
      },
    ],
  },
  {
    version: '0.34.3',
    date: '2026-07-29',
    sections: [
      {
        title: 'Changed',
        items: [
          'The license file now reserves the SPERT\u00ae brand. It has always required that the original author be credited, but it said nothing about the brand name itself \u2014 which left room to read the licence\u2019s freedom to copy and modify the code as carrying the name along with it. That was never the intent.',
          'Two clauses were added to cover it. The first names "SPERT", "Statistical PERT" and "Estimation Made Easy" as registered trademarks and "GanttApp" and "MyScrumBudget" as common-law trademarks, and grants no right to use any of them. The second requires anyone who modifies the app to release it under a different name.',
          'The effect is that the code is still free to take, change and share, credit to the original author still has to travel with it, and the brand does not. The GNU GPL v3 text itself is unchanged.',
          'MyScrumBudget was the only one of the nine SPERT\u00ae Suite repositories whose license file was already an exact copy of the suite-wide original, so this release adds the two new clauses and changes nothing else. Nothing in the app itself changed.',
        ],
      },
    ],
  },
  {
    version: '0.34.2',
    date: '2026-07-29',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Shared project members showed a raw internal account ID instead of a name or email address. This affected anyone added through an emailed invitation who had used another SPERT\u00ae Suite app but had never personally signed into MyScrumBudget.',
          'The member list now falls back to the shared suite-wide profile, so the name or email appears immediately \u2014 including for members added before this release. Nothing needs to be re-invited and no action is required.',
        ],
      },
    ],
  },
  {
    version: '0.34.1',
    date: '2026-07-26',
    sections: [
      {
        title: 'Changed',
        items: [
          'Internal repository maintenance only. No functional, data, or interface changes — MyScrumBudget behaves identically to v0.34.0. Housekeeping removed two files from the source repository that described how Firestore security rules are deployed; those rules live in the Firebase Console and are unchanged, and neither file was ever part of the app you run.',
        ],
      },
    ],
  },
  {
    version: '0.34.0',
    date: '2026-07-16',
    sections: [
      {
        title: 'Added',
        items: [
          'Archive / Unarchive projects. Project gains an optional archived flag: undefined or false means active, true hides the project from the Dashboard grid by default. Archiving is not deletion — reforecasts, allocations, and all project data are untouched and remain fully editable if you open an archived project directly. On a shared project, archiving hides it for every member (it acts on the project itself); unlike deleting a shared project (owner-only, confirmation dialog), archiving can be done by any editor and takes effect immediately.',
          '"Show archived (N)" checkbox on the Dashboard, visible only when the workspace has at least one archived project. Checking it reveals archived projects in the grid, dimmed with a small "Archived" badge.',
          'Archive / Unarchive action on each project card. Archive is a hover-revealed action alongside Export and Clone; Unarchive is always visible on an archived card, so there is a reliable way back even on touch devices.',
          'Archived status is preserved through JSON export/import, including in the Dashboard import-preview list, which now labels an incoming archived project — and flags when an existing project it conflicts with is itself archived — so neither case looks like data silently vanished.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Cloning a project never carries over its archived state — the clone is always active.',
          'The Dashboard empty state now distinguishes "no projects at all" (Getting Started checklist) from "every project is archived" (a plain message pointing at the toggle) — previously the checklist could incorrectly reappear for a user who archived their only project.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'The JSON import sanitizer was silently stripping a project tile color on import. color was never added to the import field allowlist when it shipped in v0.33.0, so any project tint was dropped on round-trip. Fixed alongside the archiving work since it touches the same allowlist.',
        ],
      },
      {
        title: 'Storage',
        items: [
          'DATA_VERSION bumped to 0.16.0. New structural no-op migration entry mirrors the shape of the existing color migration (absent archived = active; no backfill).',
          'Firestore: FirestoreProjectDoc.archived is stored as boolean | null (Firestore rejects undefined); docToProject only hydrates the field when true. The projects-collection field allowlist in the shared SPERT Firestore rules was updated to include both archived and color, deployed ahead of this release. Correction (2026-08-27): this entry originally read “Cloud-mode project creation was never broken by the missing color entry — a new project writes color: null, and a null-valued field is not counted by the rules keys().hasOnly() check (unlike a non-null value).” That is false. It has since been measured directly against the Firestore rules engine, with positive, negative and hasAll controls: a field explicitly set to null IS a present key, so keys().hasOnly() counts it and rejects the write. Both createProject and saveProject always send color, coalesced to null when unset, so between v0.33.0 (2026-06-03), which shipped color, and the rules fix on 2026-07-16, cloud-mode project creation and saving were rejected. Cloud storage adoption is near zero and no report was received, so whether any user was affected is unknown. The archive toggle writes a non-null archived: true, so the allowlist entry keeps that path safe.',
          'The strict import validator now type-checks the optional archived field. The lenient localStorage guard is intentionally unchanged.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '1136 → 1159 across 74 files (+23): archiving coverage across migrations (v0.15.0 to 0.16.0 no-op + idempotency), validation, sanitizeImport, useProjects (archive/unarchive), ProjectCard (badge/buttons/dimming), dashboardCard (clone-drops-archived + getDashboardEmptyState), firestoreUtils (archived hydration), localStorage (reorderProjects data-loss guard), and importUtils (conflict labeling).',
        ],
      },
    ],
  },
  {
    version: '0.33.6',
    date: '2026-06-28',
    sections: [
      {
        title: 'Security',
        items: [
          'Added a postcss ^8.5.10 override to close GHSA-qx2v-qp2m-jg93 (PostCSS cross-site scripting via an unescaped </style> in its CSS stringify output; Moderate, CVSS 6.1, affects postcss < 8.5.10). next 16.2.9 pins postcss 8.4.31; because Tailwind v4 had already pulled a newer postcss 8.5.x to the top level, the copy Next pins could not dedupe and survived as a vulnerable nested node_modules/next/node_modules/postcss 8.4.31. npm audit attributed it to next via the postcss dependency path — a phantom next 16.2.9 → 16.2.9 advisory — which is why the deferred audit in v0.33.5 did not surface it. The override collapses the tree to a single hoisted postcss 8.5.16 and removes the nested copy.',
          'The flaw is in the PostCSS CSS stringifier and is not exercised at runtime by this app (PostCSS runs at build time only), but the line is cleared for a clean audit and suite parity. Taken as a security-driven soak bypass, consistent with the rest of the SPERT suite. Verified this release with live npm audit (zero occurrences of GHSA-qx2v-qp2m-jg93) plus a green production build and all 1136 tests on Node 24.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'No application source changes. The single hoisted postcss floats 8.5.15 → 8.5.16 (current 8.5.x patch) and Next nested 8.4.31 is removed; all other dependencies unchanged (the vite 7.3.2 override is retained). DATA_VERSION stays 0.15.0; 1136 tests across 74 files pass unchanged.',
        ],
      },
    ],
  },
  {
    version: '0.33.5',
    date: '2026-06-28',
    sections: [
      {
        title: 'Security',
        items: [
          'Updated next 16.1.7 → 16.2.9, closing the ~14 Next.js advisories deferred in v0.33.3 (their fix ranges all fall at or below 16.2.6). The cluster includes eight High-severity advisories — Denial of Service via Server Components, Denial of Service via connection exhaustion in Cache Components, server-side request forgery via WebSocket upgrades, and four Middleware / Proxy bypasses (segment-prefetch routes, dynamic route parameter injection, and Pages Router i18n) — plus moderate cross-site scripting (CSP nonces, beforeInteractive scripts) and an Image Optimization DoS, and two low-severity cache-poisoning advisories. Several of the Middleware/Proxy and Image advisories are not reachable in this app (no middleware.ts, no rewrites/redirects, no i18n, no next/image usage), but the line is adopted in full for a clean audit and parity with the rest of the suite.',
          'Soak bypass (security-driven), consistent with the rest of the SPERT suite. next 16.2.9 (published 2026-06-09) has not cleared the 60-day adoption window; the bump is taken as a CVE bypass because the High cluster requires 16.2.6 or newer and the routine-soak path cannot reach a clean state until 16.2.6 clears (~2026-07-06). The other suite apps already adopted 16.2.9 the same way. Live npm audit was deferred to CI for this release; advisory closure is proven by version range.',
          'Deferred items unchanged: vite 7.3.5 (Windows-only, dev/build-only; follow-up after 2026-07-31) and the accepted esbuild (GHSA-g7r4-m6w7-qqqr) and exceljs → uuid (GHSA-w5hq-g745-h8pq) transitive advisories.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Co-bumped eslint-config-next 16.1.7 → 16.2.9 in lockstep with next. This floats the bundled eslint-plugin-react-hooks 7.0.x → 7.1.1; the code lints clean with no remediation needed. eslint stays on ^9 (eslint-config-next 16.2.9 caps its bundled plugins at eslint 9).',
          'No other dependencies moved (float guard verified): react / react-dom 19.2.5, typescript 6.0.3, vitest 4.1.5, jsdom 29.1.0, @types/node 24.12.2, firebase 12.12.1, tailwindcss 4.2.4, @vitejs/plugin-react 5.2.0, eslint 9.39.4, and the vite 7.3.2 override all unchanged. DATA_VERSION stays 0.15.0; 1136 tests across 74 files pass unchanged.',
        ],
      },
    ],
  },
  {
    version: '0.33.4',
    date: '2026-06-27',
    sections: [
      {
        title: 'Changed',
        items: [
          'TypeScript ^5 → 6.0.3 (5.9.3 → 6.0.3). A dev/build-time-only major-version bump; the production bundle is unchanged. TypeScript 6.0 tightened side-effect import checking, so a one-line ambient declaration (src/types/css.d.ts: declare module "*.css") was added so the build type-check gate accepts the globals.css side-effect import. No deprecated-option migrations were needed (target ES2017 is unaffected); all 1136 tests pass.',
        ],
      },
    ],
  },
  {
    version: '0.33.3',
    date: '2026-06-27',
    sections: [
      {
        title: 'Security',
        items: [
          'Updated next 16.1.6 → 16.1.7, closing "HTTP request smuggling in rewrites" (GHSA-ggv3-7p47-pfv8, Moderate) plus four further advisories that 16.1.7 also resolves: unbounded next/image disk-cache growth, unbounded postponed-resume buffering DoS, and two null-origin CSRF bypasses (Server Actions and dev HMR websocket). ~14 other Next.js advisories (version ranges below 16.2.x) remain in npm audit, deferred until a 16.2.x release clears the 60-day adoption window.',
          'The soak-eligible dependency refresh also cleared a large batch of transitive advisories pulled in by the firebase, next, and vitest updates — the entire protobuf.js code-execution / denial-of-service chain (previously the only Critical), seven undici advisories, and @grpc/grpc-js, tmp, js-yaml, picomatch, brace-expansion, flatted, and @babel/core. npm audit drops from 18 vulnerable packages to 9.',
          'vite stays at 7.3.2 this release. The two Windows-only, dev/build-only vite advisories (GHSA-v6wh-96g9-6wx3, GHSA-fx2h-pf6j-xcff; fixed in vite 7.3.5) remain deferred to a follow-up after 2026-07-31, when 7.3.5 clears the 60-day adoption window — avoiding a soak bypass for a fix that never reaches the production bundle.',
          'esbuild GHSA-g7r4-m6w7-qqqr (Low): a dev-server-only, Windows-only path-traversal advisory that now matches the refreshed esbuild 0.27.7 (a transitive build/test dependency, never in the production bundle; this app never runs esbuild\'s dev server). Accepted; expected to clear when vite advances in the deferred follow-up.',
          'exceljs → uuid (GHSA-w5hq-g745-h8pq): known non-exploitable transitive advisory (the vulnerable uuid v3/v5/v6 + caller-buffer path is unreachable; exceljs uses uuid v4 only). Accepted; no fix attempted.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Dependency refresh (all soak-eligible): firebase 12.10.0 → 12.12.1; react/react-dom 19.2.4 → 19.2.5; tailwindcss & @tailwindcss/postcss 4.1.18 → 4.2.4; vitest 4.1.4 → 4.1.5; jsdom 28.1.0 → 29.1.0; @types/node 22.x → 24.x (24.12.2); @vitejs/plugin-react 5.1.4 → 5.2.0; eslint 9.39.2 → 9.39.4.',
          'Node 24 LTS adopted: engines.node 22.x → 24.x; .nvmrc 22 → 24.',
          'Realigned eslint-disable directives after eslint-config-next 16.1.7 bundled a newer react-hooks plugin that changed which set-state-in-effect patterns it flags (comment-only; no runtime or behavioral change).',
        ],
      },
    ],
  },
  {
    version: '0.33.2',
    date: '2026-06-19',
    sections: [
      {
        title: 'Security',
        items: [
          'Updated vitest 4.0.18 → 4.1.4, closing a Critical advisory in the Vitest UI server (arbitrary file read and execute, GHSA-5xrq-8626-4rwp).',
          'Pinned vite to 7.3.2 — a transitive build/test dependency that is never shipped to users — closing three advisories: arbitrary file read via the dev-server WebSocket (High), a server.fs.deny bypass via crafted queries (High), and path traversal in optimized-dependency source maps (Moderate).',
          'Two Windows-only vite advisories remain deferred until their fix (vite 7.3.5) clears the 60-day version-adoption window; follow-up is scheduled for around 2026-07-31.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'Stabilized three date-sensitive data-migration tests that started failing once the calendar passed a fixture date (June 15, 2026); they now pin a fixed clock so results no longer depend on the day the test suite runs. Internal test-only change with no effect on the app, and unrelated to the dependency updates.',
        ],
      },
    ],
  },
  {
    version: '0.33.1',
    date: '2026-06-03',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Dashboard tile action icons. The color swatch and trash (both always shown) had an empty gap between them where the hover-revealed export and clone icons sat. Reordered the icons and made the hover pair collapse fully when hidden, so the swatch and trash now sit together at the right edge and export/clone slide in to their left on hover.',
        ],
      },
    ],
  },
  {
    version: '0.33.0',
    date: '2026-06-03',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Dashboard project tiles showed stale start/finish months. The tile read the frozen project-level dates (creation-time metadata since v0.29.0) instead of the live reforecast window, so editing a reforecast date left the month range stale — even after a refresh. Tiles now show the most-recent reforecast window (both start and finish), consistent with the Budget/EAC already shown.',
          'The project "Start / Finish" tile showed a stale date after editing and saving it. The edit form saved correctly, but the detail page rendered an out-of-date value until a manual refresh. The underlying save now completes synchronously before navigation, so the returned-to page reads the committed value.',
        ],
      },
      {
        title: 'Added',
        items: [
          'Color tint for Dashboard project tiles. A swatch picker on each tile tints the card with a curated palette (Blue, Teal, Slate, Purple, Pink), chosen to avoid the health-status colors so a tint can never be mistaken for a status. Use it to group projects however is meaningful to you.',
          'Most-recent reforecast date on each tile. An "as of {date}" stamp shows the latest reforecast date across all of a project’s reforecasts, so you can tell at a glance whether the numbers are recent. It turns amber once that date is more than 30 days old.',
          'Per-tile JSON export. A hover-revealed export icon downloads just that one project (with the settings and team pool it needs), importable through the usual Dashboard import.',
          'Per-tile clone. A hover-revealed clone icon duplicates a project, naming the copy "<name> - Copy (1)", "- Copy (2)", and so on.',
        ],
      },
    ],
  },
  {
    version: '0.32.1',
    date: '2026-05-30',
    sections: [
      {
        title: 'Documentation',
        items: [
          'New Charter Budget Reference Guide (PDF) added to the About page. A companion to the Quick Reference Guide that documents the full statistical model behind the Charter Budget feature — the coefficient-of-variation calibration by project type, the additive risk-factor adjustments, the three probability distributions (Normal / Lognormal / Beta-PERT), the optimism-bias option, the P80-schedule integration guidance, and the underlying research basis.',
          'Updated Quick Reference Guide (PDF). Now covers the Charter Budget panel, pool-member archiving, the conflict-aware per-project import flow, and other features added since the previous edition.',
        ],
      },
    ],
  },
  {
    version: '0.32.0',
    date: '2026-05-30',
    sections: [
      {
        title: 'Charter Budget',
        items: [
          'New Charter Budget panel on the project detail page turns the deterministic ETC into an uncertainty-adjusted charter budget at a chosen confidence percentile (P60–P95) and distribution (Normal / Lognormal / Beta-PERT). Complete a five-question risk profile — project type, requirements clarity, team experience, org-change impact, integration complexity — and the model derives a coefficient of variation and computes the charter budget, with live ETC as the cost basis. An explainable planning heuristic where every contingency dollar traces to a selection — explicitly not a guarantee.',
          'Live CV breakdown (green favorable / amber unfavorable), results cards (applied CV, σ, P50 median, charter budget), and a distribution-specific mini chart all update as you adjust the profile. Apply writes the charter amount as the reforecast baseline budget.',
          'Optimism-bias uplift (opt-in): a direct-percentage adjustment that raises the cost basis before contingency, shown as a distinct line so expected-overrun correction and risk contingency are separated for the sponsor. Defaults to off.',
          'Manual CV override (8–50%) bypasses the governance ceiling — a deliberately-typed value is not a "scope unstable" signal. The CV is otherwise clamped to [8%, 50%], with the 50% ceiling surfaced as a governance signal that scope may be too unstable to charter.',
          'Schedule-source nudge: flag that the ETC came from a P80+ schedule forecast (e.g. SPERT® Forecaster) and the panel recommends targeting P60 rather than stacking P80 cost on a P80 schedule.',
        ],
      },
      {
        title: 'Charter badge & staleness',
        items: [
          'The Baseline Budget tile shows a compact charter badge (P{n} · distribution, with +N% bias and stale variants) and a Set / Edit charter budget link.',
          'A charter records the ETC it was calculated against. When live ETC later drifts as actuals accrue, the badge and panel show a "stale" indicator — the charter is a point-in-time artifact, so drift is surfaced rather than auto-recomputed.',
        ],
      },
      {
        title: 'Bug fixes',
        items: [
          'Charter "Apply as baseline budget" now rounds to the nearest whole dollar. Previously the raw computed quantile (e.g. 108095.3970112618) was written verbatim into the baseline budget field.',
        ],
      },
      {
        title: 'Data & import',
        items: [
          'The charter budget is stored per-reforecast (alongside the baseline budget), so each reforecast snapshot carries its own charter. Undo/redo, cloud sync, and JSON export/import all round-trip it. No data migration is required — projects without a charter simply have none. Re-baselining (a manual edit of the Baseline Budget field) clears the charter.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '1095/1095 passing across 71 test files. New coverage for the charter-budget math engine (golden multipliers, inverse-normal precision, distribution invariants, CV clamp and governance flags), the apply / clear / no-op-guard write paths, and the import sanitize + strict validation matrix. Independently re-verified by a five-dimension adversarial pass (math, governance, import round-trip, write paths, staleness) with zero blockers.',
        ],
      },
    ],
  },
  {
    version: '0.31.0',
    date: '2026-05-26',
    sections: [
      {
        title: 'Bug fixes',
        items: [
          'E2a — Signing out in local storage mode no longer clears local projects, settings, team pool, changelog, or origin fingerprint. Only cloud-mode sign-out clears these keys. Users who briefly sign into Firebase and sign out without switching to cloud retain all their work.',
          'A3 — Reforecast notes textarea, dashboard threshold inputs, and reforecast date inputs now use local buffers that reject incoming cloud-sync updates while the user is actively typing. Per-keystroke commits to the store are preserved so undo/redo is unaffected. ReforecastToolbar additionally clamps date values through a single source (the same function that writes the store) so the displayed input never diverges from the stored value, and an empty-input clear is safely ignored without leaving a blank display over a populated store.',
          'D2 — Pending debounced saves are flushed on tab close (pagehide and beforeunload). Edits made within 500ms of closing the tab are no longer silently discarded. In cloud mode with no authenticated user, pending writes are cancelled instead of flushed to avoid a guaranteed PERMISSION_DENIED.',
          'I3 — Pending debounced saves for a project are cancelled before deletion, closing the race where an in-flight setDoc(merge:true) could re-create the deleted document. Residual window: ~200ms after a debounce fire (in-flight network, accepted).',
        ],
      },
      {
        title: 'Improvements',
        items: [
          'I2 — Cloud listener permission-denied errors now trigger a data reload to evict inaccessible projects, instead of leaving stale data visible until page refresh. Reloads triggered by permission-denied are silent across the chain (no toast) — useSettings and useTeamPool both react to the same settings-listener bus emit, and silent eviction matches the typical user context (sign-out cascade, admin revocation).',
          'C1 — Firestore project, settings, and team-pool saves now use explicit mergeFields instead of merge:true, making the write contract auditable. Ownership / identity fields (owner, members, order, createdAt, _originRef, _changeLog, schemaVersion) are explicitly excluded from saveProject so the v0.30.0 import "replace" path continues to preserve them.',
          'K2 — Settings documents now include schemaVersion: 2, providing an integration point for future settings-schema migrations. getSettings now carries a comment marking that integration point; legacy docs without schemaVersion should be treated as version 1.',
          'J1 — The import Apply button is disabled while cloud projects are loading (cloud mode only), preventing duplicate-project races on first sign-in. Close the dialog, wait for the dashboard to show existing projects, then re-open the file. Local mode and post-hydration cloud are unaffected.',
        ],
      },
      {
        title: 'Behavioral notes',
        items: [
          'Mid-edit undo (Ctrl+Z while typing notes): the store reverts correctly but the textarea continues to display the typed text while the user remains focused. On next blur, the textarea snaps to the undone value. Undo/redo after blur is fully correct.',
          'msb:originRef and msb:changeLog are now preserved on local-mode sign-out. These per-browser fingerprint keys belong to the browser, not the Firebase account, and should persist across sign-in/sign-out cycles.',
          'Threshold inputs (Settings → Dashboard Thresholds): if the user focuses a threshold field, types, collapses the section without blurring, then focuses a different threshold field and navigates away, the first field\'s typed value is lost — only the second field commits. To save, blur (Tab or click out) before collapsing.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '1055/1055 passing (~44 net additions). New tests: signOutCleanup mode-gating + cloud / local sessionStorage matrix; ReforecastNotes echo-guard + onBeginEdit ordering + onBlur snap; ThresholdSettings local buffer + unmount-commit (new file); ReforecastToolbar date echo-guard; pendingSaveRegistry flushAll + registerKeyed/cancelByKey (full replacement); tabCloseFlush handlers (new file); useDebouncedSave registry integration; useProjects deleteProject ordering + reload error matrix (permission-denied vs network); useSettings + useTeamPool reload error matrix; ImportPreviewSection cloudDataReady Apply gating.',
        ],
      },
    ],
  },
  {
    version: '0.30.0',
    date: '2026-05-19',
    sections: [
      {
        title: 'Level 4 import capability',
        items: [
          'The legacy all-or-nothing "Import JSON" flow in Settings is retired. A new Dashboard import surfaces a per-project preview with conflict detection and per-row decisions (Add / Skip / Replace), plus independent Keep/Replace for Settings and Keep/Merge/Replace for the Team Pool. The default for every conflict is Skip — Replace is always an explicit user choice, never a default.',
        ],
      },
      {
        title: 'Added',
        items: [
          'Per-project import preview with Add / Skip / Replace controls. ID conflicts and name conflicts (case-insensitive, NFC-normalized) are labeled with the colliding project\'s name.',
          'msbExportKind: "dataset" discriminant added to every export. Future-proofs the format guard at the import boundary — any non-"dataset" value is rejected. Legacy exports without the field continue to import.',
          'Duplicate-ID protection in the import file. Subsequent duplicates are dropped; the preview shows a "N of M from file" header and a notice naming the count.',
          'Cloud hydration hint in the preview when cloud mode is active but no existing projects are visible — narrows the post-sign-in race window.',
          'Two-layer stale-data guard during apply: Layer 1 reads existing projects at parse time, Layer 2 re-reads at apply time. If a target was deleted or renamed between layers, "replace" falls back to "add" instead of clobbering an unrelated project.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'DataPortability (Settings page) is now export-only. The Settings "Import JSON" UI and its window.location.reload() onImportComplete consumer are removed. The new flow on the Dashboard notifies subscribers via cloudSyncBus, so the dashboard re-renders without a full page reload.',
          'Apply order is teamPool → settings → projects. firestoreRepo.createProject and saveProject snapshot the team pool at write time; writing the pool first ensures every imported project\'s _teamSnapshot reflects the final pool state.',
          'firestoreRepo.saveProject JSDoc clarifies which fields are written every save vs. preserved by merge:true, and calls out the v0.30.0 import "replace" path\'s dependency on that preservation.',
        ],
      },
      {
        title: 'Security / hardening',
        items: [
          'Import boundary unchanged: same parseImportJson (prototype-pollution-safe), validateAppState, and sanitizeAppState chain from v0.28.2. The msbExportKind discriminant check runs on the raw parsed object before migrate/sanitize.',
          'Cloud "add" decisions regenerate Project.id to prevent Firestore document-ID collision with another workspace\'s unreadable document. Internal IDs (Reforecast, Assignment, Allocation.memberId) are intentionally preserved — they are document-scoped, not cross-document references.',
        ],
      },
      {
        title: 'Deferred (documented limitations)',
        items: [
          'Cloud-flip migration paths (firestoreRepo.importAll) still rewrite createdAt, order, and _originRef on each project. The Level 4 import does not touch this code path, but a local→cloud flip on an existing workspace resets those fields. Tech-debt backlog.',
          'Cloud hydration race on post-sign-in import: importing immediately after enabling cloud sync (before Firestore listeners hydrate) may cause both stale-data layers to read empty, producing duplicate "add" rows. The preview UI now flags this case; wait for the dashboard to show existing projects before importing.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '1011/1011 passing (61 net new). importUtils.test.ts (30), useImportState.test.ts (15), ImportPreviewSection.test.tsx (16). Coverage includes: normalization, conflict detection, dedup, the write-order guard, the name-conflict target-changed guard, the named-success-flag changelog gate, the Layer 2 delete-between-layers guard, the all-skip banner, the cloud hydration hint, role transitions, and component rendering.',
        ],
      },
    ],
  },
  {
    version: '0.29.2',
    date: '2026-05-15',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Edit Project → confirm date change → stale allocation grid columns. useDebouncedSave.flush() previously fired the save as a fire-and-forget Promise; the Edit page\'s "await onSubmit(...)" would resolve before the repo write completed, and router.back() mounted the detail page against stale data. flush() now returns the underlying save Promise, and the Edit page\'s applyAll() awaits it before resolving the dialog Promise. Manual browser refresh is no longer needed — this was a pre-existing bug going back further than v0.29.0.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '950/950 passing. Updated three test files (useDebouncedSave, useTeamPool, useSettings) to discard the Promise via "void" so act() stays in synchronous mode for assertions that don\'t need to await the save.',
        ],
      },
    ],
  },
  {
    version: '0.29.1',
    date: '2026-05-15',
    sections: [
      {
        title: 'UX refinement on v0.29.0 per-reforecast windows',
        items: [
          'The two competing date surfaces v0.29.0 introduced (project header tile vs. new toolbar Start/End inputs) collapse into one. The header tile and the Edit Project page now both edit the ACTIVE REFORECAST\'s window. Toolbar Start/End inputs are removed.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Header tile (ProjectSummary Start / Finish) displays the active reforecast\'s startDate / endDate. Switching reforecasts updates the displayed dates immediately.',
          'Edit Project page dates apply to the active reforecast (not the project). The v0.29.0 confirmation dialog with {from, to} adjustments now appears here on submit when the change would trim allocations, remove historical-cost entries, clamp the Reforecast Date, or clamp the Actuals Through date.',
          'PrintableReport date header and the Project Summary section\'s Start/End rows now read from the active reforecast.',
          'Productivity-window date input bounds now use the active reforecast\'s window. The fully-out-of-range warning indicator is unchanged.',
        ],
      },
      {
        title: 'Removed',
        items: [
          'Toolbar Start/End date inputs and their confirmation dialog (added in v0.29.0). The toolbar shrinks back to its v0.28.x size.',
          'PrintableReport\'s conditional "Reforecast Window" line — the header now always shows the active reforecast\'s window, so the duplicate is no longer needed.',
          'Project.startDate / Project.endDate are still stored for backward compatibility but no longer drive any runtime UI. Effectively creation-time metadata.',
        ],
      },
      {
        title: 'Data model',
        items: [
          'createNewReforecast signature change: projectStartDate/projectEndDate params replaced by a defaults: { startDate; endDate } object. Caller resolves defaults to either the source reforecast\'s window (when copying) or the baseline reforecast\'s window (when creating blank). Matches the mental model that new scenarios inherit from the original plan.',
          'No migration needed — v0.14.0 schema unchanged.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '950/950 passing. Removed the toolbar Start/End commit-handler props from ReforecastToolbar.test.tsx. createNewReforecast test calls updated to the new defaults-object signature.',
        ],
      },
    ],
  },
  {
    version: '0.29.0',
    date: '2026-05-14',
    sections: [
      {
        title: '⚠️ Breaking semantic change',
        items: [
          'Reforecast.startDate format changed from YYYY-MM to YYYY-MM-DD and is now the runtime driver for the allocation grid, calc engine, and chart rendering. Data files saved in v0.29.0 cannot be opened by v0.28.x or earlier — do not export from v0.29.0 if the destination is on an earlier version.',
        ],
      },
      {
        title: 'Added',
        items: [
          'Per-reforecast Start and End date inputs in the reforecast toolbar. Each what-if scenario carries its own window, independent of the project and of sibling reforecasts. The allocation grid, calc engine, and charts now read from the active reforecast.',
          'Confirmation dialog with exact "from → to" values. When a window change would trim allocations, remove historical-cost entries, clamp the Reforecast Date, or clamp the Actuals Through date, the dialog surfaces precise counts and adjustments before applying. Productivity windows that fall fully outside the new range are listed in the dialog and visually flagged after commit — never auto-deleted.',
          'Reforecast.endDate field (required, YYYY-MM-DD). Migration backfills from project.endDate (or the latest allocation month / rf.startDate if project end is unset). New reforecasts inherit either the project window (blank) or the source reforecast window (copy).',
          '"Reforecast Window" line in PrintableReport, rendered only when the active reforecast\'s window differs from the project\'s.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Editing the project no longer cascades to existing reforecasts. Project dates seed new reforecasts only. Each reforecast permanently carries its own window from the moment of creation. ProjectForm date helper text makes this explicit.',
          'Mid-month reforecast start dates produce partial first-month working hours. A 1.0 FTE allocation for March on a reforecast starting March 15 produces roughly half a full-March cost (same behavior already applied for project start dates).',
          'reforecastDate ("when this forecast was prepared") is independently editable. Maximum is today\'s date; a reforecastDate past the reforecast\'s end date is permitted (you can document a December forecast for a project that ended in June). Future-dated values in existing data are preserved on read.',
          'actualsThroughDate constrained to [rf.startDate, rf.endDate] when set. Cleared via the × button. Clamped in either direction during migration if it fell outside the new window.',
          'Copying reforecasts inherits the source\'s startDate/endDate, actualCost, historicalCosts, and actualsThroughDate. Carrying the actual cost record forward gives the correct EAC and variance baseline for the new scenario.',
        ],
      },
      {
        title: 'Removed',
        items: [
          'computeTimelineChangeSummary and applyTimelineChangeToReforecasts (the multi-reforecast cascade helpers) — replaced by computeSingleReforecastTimelineChangeSummary and applyTimelineChangeToSingleReforecast. The PendingSave dialog on the project edit page is gone.',
        ],
      },
      {
        title: 'Migration (automatic on first load)',
        items: [
          'Converts Reforecast.startDate from YYYY-MM to YYYY-MM-DD using the day component from project.startDate (defaults to -01 if absent or invalid).',
          'Backfills Reforecast.endDate from project.endDate (fallback chain: latest allocation month → rf.startDate).',
          'Clamps any out-of-range reforecastDate / actualsThroughDate to the new window. Migration-time clamps are silent — if you had a value near the edge of your reforecast window before upgrading, check the toolbar after the first load to confirm it landed where expected.',
          'If pre-migration data is entirely corrupt and all date fields are invalid, the reforecast window defaults to 1970-01-01 as a fail-safe — open the toolbar and enter the correct dates.',
          'Internal AppState.version advances to "0.14.0". The user-facing app version 0.29.0 and the internal schema version are intentionally independent.',
        ],
      },
      {
        title: 'Notes',
        items: [
          'Productivity windows fully outside the active reforecast\'s range receive a warning indicator (!) in the productivity-window table with a tooltip. They are not auto-deleted; the input bounds remain at project-level so users can edit windows back into the rf window without delete-and-recreate.',
          'Known edge case: if the page remains open across midnight, date constraints and confirmation dialog "from → to" values reflect the day captured at render. The committed value always matches what the dialog showed (the dialog freezes today at open time). A page refresh resolves any visual stale-date display.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '950 passing across 62 test files (was 939 / 62). Rewrote timelineChange tests for the single-reforecast helpers (computeClampedReforecastDate, computeSingleReforecastTimelineChangeSummary, applyTimelineChangeToSingleReforecast, filterHistoricalCostsByRange, summaryHasChanges). Updated all Reforecast test fixtures to YYYY-MM-DD startDate + endDate. Added C1 regression guard (end-date-only edit never adjusts reforecastDate). Added productivity-window overlap test (fully out-of-range counted, partial overlap not).',
        ],
      },
    ],
  },
  {
    version: '0.28.2',
    date: '2026-05-09',
    sections: [
      {
        title: 'Security — High',
        items: [
          'H1: myscrumbudget_profiles bulk-enumeration block (rules + code). Replaced `allow read: if isAuth()` with auth-only `get` plus `list: if isAuth() && request.query.limit <= 1` on myscrumbudget_profiles. MSB was the LAST app in the suite still on the legacy unbounded read; the rule change closes the bulk email/displayName/photoURL harvest vector. Companion app-side change deletes SharingSection.tsx and the legacy findUidByEmail / addProjectMember / removeProjectMember in sharing.ts (the only callers of the unbounded getDocs(collection(myscrumbudget_profiles)) query), plus the <SharingSection> ternary branch in src/app/projects/[id]/page.tsx. The active member-add path runs through callSendInvitationEmail (Cloud Function, server-side authority); getProjectMembers survives unchanged for the BulkSharingSection member list.',
          'H2: XLSX export formula-injection sanitization. Added an xlsxSanitize helper in src/features/reforecast/lib/excelExport.ts that prepends \' to any string whose first character is =, +, -, @, \\t, or \\r — Excel/LibreOffice/Sheets evaluate such cells as formulas on file open. With v0.28.0 bulk invitations live, a collaborator could rename themselves to =HYPERLINK(...) or =cmd|\'/c calc\'!A1 and any other collaborator who downloads the Resource Plan would auto-evaluate the payload. Sanitization applied to member name, role, the title cell, and the row-2 metadata line. Allocation cells are numeric and unchanged.',
          'H3: JSON import field-strip pass. Added src/lib/utils/sanitizeImport.ts exporting sanitizeAppState, which reconstructs the entire imported tree using per-entity allowlists drawn directly from the domain types. Applied in DataPortability.handleImport AFTER validateAppState, so the data flowing into repo.importAll (and on cloud-flip into Firestore) is guaranteed to contain only known keys. Closes the smuggle vector where a malicious export file could inject `members: { "<victim_uid>": "owner" }`, `_admin: true`, or other unknown fields onto a project, reforecast, allocation, or settings entity. Defense-in-depth on top of the v0.28.2 (M5) Firestore field allowlist; this layer also covers fields nested inside arrays where no rule guard exists.',
        ],
      },
      {
        title: 'Security — Medium',
        items: [
          'M1: prototype-pollution defense at the JSON parse boundary. Added src/lib/utils/safeJsonParse.ts exporting parseImportJson, which uses a JSON.parse reviver to drop __proto__, constructor, and prototype keys at every depth. DataPortability.handleImport now calls parseImportJson instead of JSON.parse. Closes the prototype-pollution sink where {"__proto__": {"isAdmin": true}} JSON, when later spread into a literal (as multiple migrations in migrations.ts do), would invoke the __proto__ setter and pollute Object.prototype for the runtime.',
          'M2: BulkSharingSection runtime role guard. handleSend now collapses the role state variable to "editor" for any value other than "viewer" before forwarding to callSendInvitationEmail. The setRole(e.target.value as "editor" | "viewer") cast is erased at runtime; a bundle-modified or DevTools-tampered client could send role: "owner" and rely entirely on the Cloud Function\'s own role validation. Defense-in-depth.',
          'M3: callable wrapper runtime input validation. callSendInvitationEmail, callRevokeInvite, and callResendInvite in src/lib/firebase/invitations.ts now reject malformed inputs at the wrapper layer before invoking httpsCallable: non-empty bounded strings for modelId (≤200) and tokenId (≤200), role ∈ {editor, viewer}, emails must be a non-empty array of ≤50 entries. Same defense-in-depth rationale as M2.',
          'M4: rules — myscrumbudget_projects create rule binds top-level owner. Added request.resource.data.owner == request.auth.uid to the create predicate. Closes the split-state vector where members[self] == "owner" but the top-level owner points to another UID, which would break removeCollaborator Guard 2 in src/lib/firebase/invitations.ts:79. Matches the M5 fix already shipped in Story Map v0.29.2 / GanttApp v0.22.2 / Scheduler v0.42.6 / CFD v0.12.2 / Forecaster / AHP.',
          'M5: rules — myscrumbudget_projects field allowlist. Added a myScrumBudgetProjectFields() helper enumerating the 14 legitimate keys (mirrored from firestoreRepo.ts createProject / saveProject / importAll) plus keys().hasOnly() on create and affectedKeys().hasOnly() on update. Rejects any unknown field at the rule layer; allowlist must stay in sync with the converter.',
          'M6: useCloudSync listener error logs narrowed to error code only. Both onSnapshot error callbacks for the projects query and the per-user settings doc previously logged the full FirestoreError object, whose serialization frequently includes the document path (e.g., permission-denied at /myscrumbudget_projects/abc123). A malicious browser extension scraping console output could harvest project IDs. Now logs only (err as { code?: string })?.code ?? "unknown".',
          'M7: XLSX export title/metadata cells sanitized. Applied xlsxSanitize to the title cell and row-2 metadata line even though both currently sit inside a static prefix that shields formula evaluation today. Hardens against a future refactor that drops or reorders the prefix.',
        ],
      },
      {
        title: 'Security — Low',
        items: [
          'L1: legacy SharingSection + sharing.ts paths deleted. See H1 above for the deletion details.',
          'L2: SESSION_KEY cleanup on cloud-flip rejection. useInvitationLanding\'s Effect 2 IIFE catch block now drops msb:invite-session from sessionStorage immediately rather than relying on the 30s timer fallback.',
          'L3: SESSION_KEY cleanup on sign-out mid-claim. New Effect 2b in useInvitationLanding: when user becomes null while state === "claiming", clear the stale token and reset state to "idle". Without this, a sign-out + sign-in within the 30s timer window could re-enter the flow with the previous user\'s token.',
          'L4: [sharing] log hygiene. getProjectMembers no longer interpolates the failing UID into its console.warn message and now logs only the error code.',
          'L5: [profileWrites] log hygiene. writeSpertsuiteProfile and writeMyscrumbudgetProfile now log only the error code on failure, not the full FirebaseError.',
          'L6: sessionStorage cleared on sign-out. Added a SESSION_CLEAR_ON_SIGN_OUT array beside CLEAR_ON_SIGN_OUT in signOutCleanup.ts and a matching loop in performSignOutCleanup. Closes the leak where msb:invite-session (a per-tab invite token) survived a same-tab sign-out and would surface to the next signed-in user.',
          'L7: bare signOut() export removed from src/lib/firebase/auth.ts. The wrapper had no callers and was a footgun — autocomplete-driven imports could bypass performSignOutCleanup and revoke credentials without clearing localStorage / sessionStorage / storage mode / repo. All sign-outs now route through performSignOutCleanup (or useAuth().signOut, which calls it).',
          'L8: passive token expiry routes through performSignOutCleanup. AuthProvider.subscribeToAuth now tracks a previousUserRef and, on transition from non-null → null without an explicit signOut(), fires performSignOutCleanup. An idempotency flag inside performSignOutCleanup makes the explicit-then-passive double-call safe (the second invocation short-circuits). Closes the gap where a passive expiry would leave a debounced save firing against a revoked credential plus localStorage/storage-mode pointing at the previous user\'s session.',
          'L9: defensive comments in useDebouncedSave. Both save() and flush() console.error sites now carry a comment explaining that value (the closed-over T) MUST NOT be added to the log because it can contain member emails / UIDs. Future-maintainer trap mitigation.',
          'L10: resend-cap UX-only-disable comment in BulkSharingSection. Documents that the disabled={atCap} button is UX only — the 5×/invitation cap is enforced authoritatively by the resendInvite Cloud Function plus allow write: if false on spertsuite_invitations.',
          'L11: Excel import length caps. excelImport.ts row-parse loop now rejects rows where the name exceeds 200 chars or the role exceeds 100 chars with a new E10 error code. Replaces a cryptic post-save Firestore-1MB-doc-limit error with a clean parse-time rejection.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '939 passing across 62 test files (was 911 / 59). New test files: safeJsonParse.test.ts (6 tests), sanitizeImport.test.ts (7 tests), excelExport.sanitize.test.ts (7 tests). Extended invitations.test.ts with 8 new tests covering the M3 runtime input validation paths (empty modelId, oversized modelId, role: owner, role: arbitrary string, empty emails array, oversized emails array, empty tokenId, oversized tokenId).',
        ],
      },
      {
        title: 'Out of scope / deferred',
        items: [
          'L12 (useProject undo/redo nested-setState pattern): no security impact. Existing investigation-flag comment from v0.28.1 remains. Revisit before any React major upgrade or strict-mode tightening.',
          'All dependency upgrades: every non-current dep was inside the 60-day hold window per the v0.28.1 audit. Unchanged in v0.28.2.',
        ],
      },
    ],
  },
  {
    version: '0.28.1',
    date: '2026-05-09',
    sections: [
      {
        title: 'Refactored',
        items: [
          'Extracted Excel-import diff logic from ResourcePlanExcelPanel.tsx into src/features/reforecast/lib/importDiff.ts. The two pure helpers computeImportDiff and countAllocationDiffs (and the ImportDiff interface) are pure data transforms with typed inputs/outputs and no React or UI state — they were doing the heaviest lifting in the file (member matching by lowercased name, fallback-to-Unknown logic, symmetric-diff allocation counting) but couldn\'t be unit-tested through the component surface. Moving them to a sibling library file shrinks the panel from 486 → 328 LOC and unlocks direct testing. ResourcePlanExcelPanel.tsx now imports computeImportDiff and the ImportDiff type from ../lib/importDiff. warningToToastMessage, slug, and ImportConfirmDialog stay in the parent file — no reuse surface and tightly coupled to the panel\'s render path.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'useDebouncedSave.flush() now wraps the synchronous saveFn call in Promise.resolve(...).catch(...) to match the existing pattern in the debounced save() callback. saveFn is typed (value: T) => void, but real callers (notably persistProject in useProject) return a Promise. When the user triggered an undo/redo (which calls flush() to bypass the 500ms debounce) and the underlying Firestore save rejected — permission change, network drop, etc. — the rejection became an unhandled-promise warning rather than a logged error. flush() now logs the same [useDebouncedSave] flush failed: prefix that save() already used.',
        ],
      },
      {
        title: 'Tidy',
        items: [
          'Loosened stripUndefined\'s generic constraint from <T extends Record<string, unknown>> to <T extends object> in src/lib/storage/firestoreUtils.ts. Interface types like FirestoreProjectDoc are not structurally assignable to Record<string, unknown>, which previously forced two callers in firestoreRepo.ts (createProject, project import) to use `as unknown as Record<string, unknown>` double casts. The function body iterates Object.entries(obj) so the runtime is unchanged; only the call-site type signatures get cleaner. Both double casts removed.',
          'Investigation-flag comments added at two sites that work today but warrant a second look before adjacent changes: (1) useProject.ts undo/redo nest setRedoStack/setProject/setUndoStack updaters in a way that technically violates React\'s "updaters are pure" contract — revisit before any React major upgrade or strict-mode tightening; (2) firestoreRepo.ts saveProject/createProject invoke repo.getTeamPool() through the delegating module — revisit before introducing any concurrent or cross-tab path that could swap the active repo while a save is awaiting the pool snapshot. No behavior change in either case.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '911 passing across 59 test files (was 899 across 58). New: src/features/reforecast/lib/__tests__/importDiff.test.ts covering computeImportDiff (case-insensitive pool match + assignment-id reuse, fallback-to-Unknown when role is not in laborRates, role kept when it matches a labor rate, orphaned existing assignments → removedCount, only emits new allocations for value > 0, detects allocation changes vs. active reforecast) and countAllocationDiffs (identity case, increase, removal, newly-added month, assignment-id rotation with stable poolMemberId/value as a non-change). Extended useDebouncedSave.test.ts with a flush() rejected-promise path that asserts console.error fires with the [useDebouncedSave] flush failed: prefix.',
        ],
      },
    ],
  },
  {
    version: '0.28.0',
    date: '2026-05-08',
    sections: [
      {
        title: 'Added',
        items: [
          'Feature flag enabled — bulk invitations live in production as of 2026-05-08.',
          'Bulk project invitations. Project owners can invite collaborators by email from the project Sharing section: paste a list of emails (separated by commas, spaces, or newlines), pick a role (Editor or Viewer), and send. Existing SPERT Suite users are auto-added as members; new users receive a one-click join link via email.',
          'Pending invitations list: each pending row shows the invitee email, role, and resend counter (N/5). Owners can Resend (capped at 5 per invitation) or Revoke (with a ConfirmDialog). Resend success shows an inline "Invitation re-sent." confirmation that auto-clears after ~3 seconds.',
          'Result chips render after each send: green Added (auto-added existing user), blue Invited (new user, email sent), red Failed (CF rejected — rate limit, malformed, etc.), amber Invalid (client-side EMAIL_RE rejection — these never hit the CF, so the textarea retains its content for correction).',
          'New /?invite=<token> URL handler: when a user lands on MyScrumBudget via an invite email link, an InvitationBanner appears as a centered card above the page content. Pre-auth state shows Sign in with Google / Microsoft buttons (powered by the new shared useSignInWithTosGate hook). After sign-in, the banner transitions through Verifying → "You now have access to: <project name>" or a 30-second-grace timeout to a "didn\'t match your account" failure message.',
          'Backed by four Firebase Functions in the shared spert-suite project (us-central1): sendInvitationEmail, claimPendingInvitations, revokeInvite, resendInvite. The daily expireInvitations scheduled function (03:00 UTC) sweeps stale pending invitations to expired across all SPERT apps automatically.',
        ],
      },
      {
        title: 'Changed (flag-independent — ships in all v0.28.0 builds)',
        items: [
          'User profiles dual-written to spertsuite_profiles on every auth resolution. The new cross-app collection enables email→uid lookup for the invitation system. Writes are fire-and-forget; failures are warned to the console but do not block sign-in. Privacy-relevant: every signed-in MSB user now has a doc in this shared collection (displayName normalized via getFirstName, email lowercased, photoURL).',
          'myscrumbudget_profiles write moved from auth.ts ensureProfile() into AuthProvider.onAuthStateChanged. Previously the profile write only happened at explicit signInWithPopup resolve; it now runs on every auth resolution including page reloads. Returning users\' lastLogin timestamp updates on every page load. Body preserved verbatim from ensureProfile (no normalizeDisplayName, "" email fallback, conditional createdAt) — this is a move, not a refactor.',
          'AuthProvider callback ordering fixed: setLoading(false) now fires BEFORE setUser(user) inside subscribeToAuth\'s callback. React 18 batches the two synchronous state updates, but the order matters for downstream effects with deps [user] or [loading] — they now see a clean (loading=false, user=X) transition in a single render instead of an intermediate (loading=true, user=X) state.',
          'TOS-gated sign-in logic deduplicated. The pendingProvider/showTosModal/handleSignIn/handleTosAccepted pattern previously inlined separately in CloudStorageModal.tsx and CloudStorageSection.tsx is now in a shared useSignInWithTosGate hook. Behavior identical: auth/popup-closed-by-user and auth/cancelled-popup-request silent-return; auth/popup-blocked surfaces an inline "Pop-up was blocked..." message; all other errors flow through sanitizeFirebaseError. Both consumers refactored to use the hook.',
          'Cloud-flip helpers extracted to src/lib/storage/cloudFlipHelpers.ts. setHasUploaded and getHasUploaded were duplicated as private functions in both cloud storage components; they are now shared exports so the new useInvitationLanding hook can flip storage mode on invite arrival without re-implementing the same localStorage protocol.',
          'New shared invitation modules: src/lib/firebase/profileWrites.ts (writeSpertsuiteProfile and writeMyscrumbudgetProfile, each with intentional asymmetry comments), src/lib/firebase/claimPendingInvitations.ts (claimPendingInvitationsAndNotify with emailVerified/db/functions guards and Lesson 27 payload gate before dispatching spert:models-changed), src/lib/firebase/invitations.ts (listPendingInvites filtering on (inviterUid, modelId) per Lesson 52, removeCollaborator with three-guard runTransaction per Lesson 50, async callable wrappers with requireFunctions() null-check, mapInvitationError with context discriminator per Lesson 13).',
          'src/hooks/useInvitationLanding.ts: state machine driving the InvitationBanner (idle → pre_auth → claiming → claimed | failed). Module-level captureInviteTokenFromUrl() captures ?invite= synchronously at import time before MigrationGuard\'s null-render can block the banner from mounting. SESSION_KEY consumed on claimed transition, on auto-fail timer, and on dismiss — page reload after any of these does NOT re-show the banner. Effect 5 filters claimed[] to MSB-only (cross-app claims still happen server-side; only the MSB banner display is per-app).',
        ],
      },
      {
        title: 'Performance',
        items: [
          'Parallelized getProjectMembers profile lookups. The legacy serial for-of loop with await getDoc inside scaled wall-time as O(N) round-trips. Now uses Promise.allSettled across all member uids — wall-time drops to O(1) round-trips. A rejected per-uid lookup is logged to console.warn and the member is still surfaced with empty displayName/email (matches prior per-uid try/catch fallback). The existing SharingSection benefits from this immediately; BulkSharingSection inherits it.',
        ],
      },
      {
        title: 'Security',
        items: [
          'CSP connect-src expanded to include https://*.run.app. Firebase Functions v2 callables may resolve to either *.cloudfunctions.net or *.run.app at runtime; without *.run.app, Cloud Run-backed callables would be blocked in production only (localhost cannot detect this). Slated for narrowing to a more specific pattern (likely *.uc.a.run.app for us-central1 v2) in a follow-up commit before the feature flag flips.',
          'New runTransaction-based removeCollaborator in src/lib/firebase/invitations.ts replaces the legacy updateDoc-based removeProjectMember (which only had Guard 3, owner-target). The new function adds Guard 1 (self-removal pre-check, before transaction) and Guard 2 (caller-must-be-owner, defense-in-depth inside the transaction read). UI is owner-gated, so Guard 2 should never fire in normal use; it logs a console.warn if it does ("non-owner attempted remove — UI gating bypass?"). First use of runTransaction in the MSB codebase.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '899 passing across 58 test files (was 863 across 53). New: parseBulkEmails (10 cases — delimiter variants, dedup, empty input, mixed valid/invalid), invitations.ts (10 cases — three guards × two failure paths × happy path × null-functions guard × Lesson 13 mapInvitationError context discriminator), claimPendingInvitations (4 cases — emailVerified guard, payload gate, success dispatch, console.error on CF failure), profileWrites (7 cases — null email skip, lowercased email, normalized displayName, no uid field, serverTimestamp after spread, conditional createdAt, "" fallback for legacy compatibility), captureInviteTokenFromUrl (5 cases — happy path, enabled=false no-op, no-?invite= no-op, idempotency, fragment preservation). vi.hoisted profileWrites mock template documented but skipped — Step 0c audit found zero AuthProvider tests render <AuthProvider>.',
        ],
      },
    ],
  },
  {
    version: '0.27.1',
    date: '2026-05-06',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Tightened print/PDF report column alignment and label/value spacing. The three executive-summary tables on page 1 (Project Summary, Active Reforecast, Forecast Metrics) previously rendered as independent <table> elements with no fixed column widths, so each table auto-sized its 4 columns from its own content. Two visible problems: (1) cross-section zig-zag — column edges landed at different X positions across sections because Project Summary stretched its label column to fit "Estimate to Complete (ETC)" while Forecast Metrics only needed enough room for "Budget Ratio"; (2) within each row, labels and their values sat at opposite edges of a half-width band with a large dead gap between them.',
          'Five-track shared layout — all three tables now use a shared <colgroup> of 27% / 14% / 18% / 27% / 14% (label-L | value-L | GAP | label-R | value-R) with table-layout: fixed via the table-fixed Tailwind class. Each value sits directly next to its own label, the two label/value pairs are separated by a visible 18% whitespace channel in the middle, and column edges line up at identical X positions across all three sections regardless of label length.',
          'Each row renders five <td>s with an empty aria-hidden spacer cell at index 2 to occupy the gap track. Page-side margins are unchanged (still set by @page in globals.css).',
          'Value cells (column 2 and column 5) are right-aligned. Currency stacks cleanly — $250,000 over $20,000 align by their last digit, which is the standard convention for financial reports. The colored EAC value cell on the Project Summary row keeps its RAG color and bold weight, just right-aligned now.',
          'Print-only label tweaks so the longest labels comfortably fit the narrower 27% label column without crowding their numeric values: "Estimate to Complete (ETC)" → "Est. to Complete (ETC)", "Estimate at Completion (EAC)" → "Est. at Completion (EAC)", and "NPV" → "Net Present Value" (the acronym is not otherwise explained in the printed report). The on-screen ProjectSummary and ForecastMetricsPanel keep their full "Estimate" / "NPV" labels — these tweaks are scoped to PrintableReport.tsx only.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '863 passing across 53 test files (no test changes — purely a print-only CSS/layout adjustment with no behavioral surface).',
        ],
      },
    ],
  },
  {
    version: '0.27.0',
    date: '2026-05-06',
    sections: [
      {
        title: 'Added',
        items: [
          'Violet "Under Budget" health status. A fourth dashboard status indicator activates when a project\'s EAC tracks more than a user-configurable percentage below its baseline budget (default: 20%). The business trigger: teams running materially under budget often need to issue a formal change request to sponsors and stakeholders. Configure in Settings → Dashboard Thresholds → "Violet under (%)".',
          'Boundary semantics for violet are exclusive (variancePercent === -20 stays green; variancePercent < -20 is violet), symmetric with the existing amber/red boundaries. The amber/red over-budget logic is unchanged — only the previously-always-green under-budget half is split into green (within violet threshold) and violet (beyond it).',
          'Violet display surface area: dashboard project cards, project detail summary, and the printable PDF report all render the violet dot indicator (●) and "Under Budget" label using text-violet-600 / dark:text-violet-400 (text-violet-700 in print, light-only).',
          'Settings → Dashboard Thresholds gained a "Violet under (%)" input row beneath the existing red row, plus an inline warning when violetPercent === 0 ("any under-budget project will trigger Violet"). The legend paragraph beneath the inputs documents all four bands.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'Cloud-mode users with pre-v0.27.0 Firestore settings docs would have read trafficLightThresholds without violetPercent — the existing data.trafficLightThresholds ?? DEFAULT_SETTINGS.trafficLightThresholds short-circuit returns the truthy LHS object, so the violet field was never injected on first load. firestoreRepo.ts:56 now uses a merge-with-defaults pattern: { ...DEFAULT_SETTINGS.trafficLightThresholds, ...(data.trafficLightThresholds ?? {}) }. User-customized amberPercent/redPercent values still survive the merge; missing violetPercent gets the 20 default. localStorage-mode users get the same outcome via the v0.13.0 migration.',
          'Form-control hygiene sweep on ThresholdSettings.tsx: the existing amber and red inputs gained autoComplete="off" (matching the standing form-hygiene rule). The new violet input also gets it.',
        ],
      },
      {
        title: 'Migration',
        items: [
          'Data migration v0.13.0 backfills violetPercent: 20 into all existing trafficLightThresholds objects. The migration is conservative: it spreads existing thresholds first so user-customized amberPercent/redPercent values are preserved, and only injects violetPercent when absent (a user who somehow already has a customized value keeps it).',
          'The historical v0.7.0 migration (which originally introduced trafficLightThresholds) is unchanged — the v0.13.0 migration runs after it in all upgrade paths.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '863 passing across 53 test files (+13 net additions). New coverage: getTrafficLightStatus boundary tests (vp = -20 green, vp = -20.1 violet), zero-threshold edge case (any under-budget triggers violet), high-threshold edge case (-99 stays green when threshold is 100), NaN regression test (degenerate metrics return green not violet), getTrafficLightDisplay("violet") shape, validateAppState rejection of missing/negative violetPercent, three new v0.13.0 migration tests (backfill, idempotency on user-customized value, preservation of amber/red).',
          'Bulk-bumped 28 migrations.test.ts assertions from 0.12.0 → 0.13.0 (final-state assertions only; intermediate-state assertions like "v0.11.0 → v0.12.0 as a no-op" were updated explicitly to acknowledge that v0.13.0 now adds violetPercent to settings).',
        ],
      },
    ],
  },
  {
    version: '0.26.4',
    date: '2026-05-03',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Form-field hygiene residual sweep. The v0.26.3 pass added autoComplete to four inputs but left a substantial backlog of Chrome DevTools form/accessibility warnings: 13 unassociated <label> elements (label sibling, no htmlFor, no implicit wrap), and ~32 <input>/<textarea>/<select> elements missing both id and name. This release closes those gaps. Goal: opening Chrome DevTools Issues panel on any page produces zero form-field-related entries.',
          'Forms with unassociated labels (ProjectForm, SharingSection, AddPoolMemberForm, ThresholdSettings, ProductivityWindowPanel add-form) now use the established useId() + htmlFor pattern (matching BaseDialog, CloudStorageModal, ReforecastNotes, ExportAttribution, SettingsForm, NewReforecastDialog, ReforecastToolbar). One useId() per component, suffixed per field. Fields also got semantic name= attributes (projectName, projectStartDate, baselineBudget, shareInviteEmail, memberName, amberThresholdPercent, addProductivityWindowStart, etc.).',
          'Tabular edit/add inputs (HolidayTable 6 inputs + 1 bulk-year checkbox, RateTable 4 inputs, PoolMemberTable edit name, ProductivityWindowPanel 6 edit-row inputs) got name= attributes. No <label> was added because the column headers serve as the visual labels per standard tabular UX.',
          'Standalone inputs with existing aria-labels (HistoricalCostsTable cost cell, ReforecastNotes textarea, ResourcePlanExcelPanel file input) and bare-context inputs (ProjectSummary inline edit, AllocationGridAddRow member-picker select, AllocationGridRow grid cell, DataPortability import-JSON file, LocalStorageWarningToggle checkbox, TosConsentModal checkbox) all got semantic name= attributes.',
          'ReforecastToolbar orphan htmlFor fixed. When editingName is true, the <select id="rf-select"> unmounts and <input id="rf-name-edit"> mounts in its place, but the surrounding <label htmlFor="rf-select"> was left pointing at the now-unmounted control. The label\'s htmlFor is now driven dynamically based on editingName, so the label always associates with whichever control is rendered.',
        ],
      },
      {
        title: 'Architecture',
        items: [
          'RoleSelect shared wrapper extended. Added optional id?: string prop (default undefined). The wrapper now always sets name="role" internally, so both call sites (AddPoolMemberForm, PoolMemberTable edit row) satisfy Chrome\'s id-or-name rule via the wrapper rather than per-call-site. Backward-compatible: existing callers without id continue to render unchanged.',
        ],
      },
      {
        title: 'Adjacent accessibility fixes (in passing)',
        items: [
          'Added aria-label to four form controls while editing them for name=/id=: ProjectSummary inline-edit input (label-as-aria for the input itself, since the wrapping role="button" container\'s aria-label only covers the static state), AllocationGridAddRow member-picker select ("Add team member to reforecast"), AllocationGridRow grid cell ("Allocation for {name} in {month}"), ResourcePlanExcelPanel and DataPortability file inputs.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '850 passing across 53 test files (no test additions or removals; same suite, all green).',
        ],
      },
    ],
  },
  {
    version: '0.26.3',
    date: '2026-05-03',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Surface Firestore write errors to the user. Routine settings, project, and team-pool saves go through useDebouncedSave, which previously caught every save failure with a silent console.error — a user editing a project offline (or with revoked Firestore permissions) saw no signal that their work was not persisted. Each consumer hook (useSettings, useTeamPool, useProject) now wraps its repo.save* call with a try/catch that emits a red error toast before rethrowing so useDebouncedSave\'s existing console log still fires.',
          'Surface Firestore real-time listener errors to the user. Both onSnapshot listeners in useCloudSync (projects query, per-user settings doc) now register error callbacks. On listener termination — permission rule change, network drop, invalid query — the handler logs to console and shows a red toast ("Cloud sync connection issue. Recent changes may not appear until reconnect."). A per-effect-cycle flag suppresses duplicate toasts when both listeners fail in the same tick. An inline comment notes that no automatic resubscribe runs — full reconnect is deferred and the user must reload or re-sign-in.',
          'Add autoComplete to four form inputs. <input type="email"> in the project Sharing section (collaborator invite) now has autoComplete="off", eliminating the unconditional browser DOM warning. Export Attribution Name field gets autoComplete="name" (user\'s own name; browser autofill is correct UX). Team Pool add-member name field and the inline edit-name field both get autoComplete="off" (third-party name; browser autofill of the user\'s saved name would be wrong).',
        ],
      },
      {
        title: 'Architecture',
        items: [
          'addToastGlobal escape hatch added to Toast.tsx. A module-level pointer that the active ToastProvider registers on mount and clears on unmount; while no provider is mounted (e.g. test harness rendering a hook directly), calls are no-ops with a console breadcrumb. Lets non-context consumers — bare-rendered hooks in tests, listener callbacks outside provider scope — surface toasts without altering hook signatures or test setup. The existing useToast() context API is unchanged.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '850 passing across 53 test files (no test additions or removals; same suite, all green).',
        ],
      },
    ],
  },
  {
    version: '0.26.1',
    date: '2026-04-30',
    sections: [
      {
        title: 'Added',
        items: [
          'Branded favicon and header icon. New spert-favicon-myscrumbudget.png (192×192 PNG, green #16a34a panels with rounded corners) replaces the default Next.js favicon as the browser tab icon and now appears to the left of the app name in the sidebar header. A charcoal dark-mode variant (spert-favicon-myscrumbudget-dark.png) auto-swaps when the active theme is dark, driven by the existing useDarkMode() hook.',
        ],
      },
    ],
  },
  {
    version: '0.26.0',
    date: '2026-04-30',
    sections: [
      {
        title: 'Added',
        items: [
          'Undo / Redo on the project detail page. Every mutation that flows through updateProject (allocation edits, assignment add/remove, productivity windows, actuals, baseline, reforecast metadata, notes, etc.) now pushes a snapshot onto a session-scoped undo stack. Ctrl+Z undoes, Ctrl+Shift+Z redoes — also Cmd+Z / Cmd+Shift+Z on Mac. Stack depth is capped at 50 (UNDO_STACK_LIMIT); history clears on navigation away from the page (in-memory only, never persisted).',
          'Undo and Redo toolbar buttons in the project page header, positioned between Print and the trash icon. Buttons are disabled (not hidden) when their respective stacks are empty so the toolbar layout stays stable; both are excluded from the print report.',
          'Commit-based grouping for the notes textarea. Focusing the notes field calls beginUndoGroup() which pushes one pre-edit snapshot and sets a guard ref; while the guard is active, subsequent updateProject calls during typing skip pushing. Blur calls endUndoGroup() which clears the guard. Net effect: an entire notes editing session — however many keystrokes — costs exactly one undo entry.',
          'Mid-edit undo/redo correctness. Both undo() and redo() clear the group flag at the very top, so a Ctrl+Z while the textarea is still focused leaves the user able to keep editing with a fresh undo entry seeded on the very next keystroke. The seeding is driven defensively from onChange (not just onFocus), since onFocus does not refire when the same focus session resumes typing after a mid-edit undo. Without these two coupled pieces, post-undo typing would be unrecoverable.',
          'Ctrl+Z and Ctrl+Shift+Z entries added to the Global group in the keyboard shortcuts dialog (Ctrl+?).',
        ],
      },
      {
        title: 'Changed',
        items: [
          'useProject hook surface extended with undo, redo, canUndo, canRedo, beginUndoGroup, endUndoGroup. Existing callers (updateProject, flush) unchanged — purely additive. Snapshots store Project references directly rather than deep clones; the existing spread-based mutators guarantee the live tree never mutates a snapshot in place. cloudSyncBus reloads bypass updateProject entirely, so inbound cloud-sync updates correctly do NOT enter the local undo history.',
          'useKeyboardShortcut shift option is now tristate. shift: true requires Shift to be pressed, shift: false requires Shift to be ABSENT, and shift: undefined matches either (the previous default, preserved for backward compatibility with the Ctrl+? registration in the sidebar). Without the false case, registering Ctrl+Z for undo would also fire on Ctrl+Shift+Z and cancel the redo handler.',
          'undo() and redo() bypass the 500ms debounce. They call persistProject(snapshot) followed immediately by flush(), so the restored snapshot is durable on the wire (localStorage or Firestore) before the function returns — no stale debounce can clobber it later.',
        ],
      },
      {
        title: 'Architecture',
        items: [
          'Single intercept point. All undo/redo bookkeeping lives in updateProject and the four group/operation callbacks on useProject. No mutation site outside the hook is undo-aware. Snapshots are pushed pre-update (so undo restores to "the state before this mutation"), and the redo stack is invalidated on every fresh user mutation.',
          'Stack containers chosen for re-render semantics. undoStack and redoStack are useState<Project[]> so the derived canUndo / canRedo flags trigger toolbar button enable/disable on push and pop. undoGroupActiveRef is a useRef<boolean> so toggling it on every keystroke\'s surrounding focus/blur cycle does NOT cause re-renders.',
          'New shared icons. UndoIcon and RedoIcon added under src/components/icons/ matching the existing Heroicons-style pattern used by TrashIcon, PencilIcon, etc.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '830 → 850 passing across 53 test files (+20 net additions, no removals). useProject.test.ts (new file, 13 tests) covers: initial load, undo/redo round-trip, redo clearing on new mutation, no-op undo/redo on empty stacks, single-entry grouping for beginUndoGroup/endUndoGroup, idempotency of beginUndoGroup, mid-group undo correctly clears the flag for continued editing, UNDO_STACK_LIMIT cap (60 mutations → 50 retained), synchronous persistence of restored snapshots via flush(), and the cloudSyncBus reload-does-not-push invariant. ReforecastNotes.test.tsx (new file, 6 tests) covers expand/collapse, value forwarding, onBeginEdit/onEndEdit on focus/blur, defensive onBeginEdit on every keystroke, and graceful operation without optional callbacks. ShortcutsDialog.test.tsx extended with one assertion covering the new Undo/Redo entries.',
        ],
      },
    ],
  },
  {
    version: '0.25.0',
    date: '2026-04-29',
    sections: [
      {
        title: 'Added',
        items: [
          'Archive / Unarchive pool members. PoolMember gains an optional archived?: boolean flag. Archived members disappear from the "+ Add member" picker dropdown everywhere — both new project rows and existing reforecasts — but continue to render normally in any saved reforecast that already references them. Historical integrity is preserved at the resolveAssignments boundary (the resolver drops the archived flag when producing TeamMember[]), so charts, EVM metrics, and AllocationGrid rows treat archived members identically to active members. The archive flag lives only on PoolMember; it never enters ProjectAssignment, TeamMember, or Firestore _teamSnapshot.',
          'Show archived (N) toggle on the Team Pool page. When the pool contains any archived members, a small toggle appears above the table; clicking it reveals a second band of archived rows below the active rows, separated by a dashed divider. Archived rows are visually muted (opacity-60) but not strikethrough — strikethrough reads as "deleted" and would mis-signal. Each archived row gets an "Unarchive" action where active rows show "Archive."',
          'Inline Archive button on delete-blocked errors. When the user attempts to delete a pool member who is referenced in any reforecast, the per-row error message now offers an "Archive instead" button right next to the offending row (instead of the previous global red banner above the table). One click archives the member and clears the error. Archived-but-still-in-use members get a different error message and no Archive button (they are already archived).',
          'AddPoolMemberForm archived-name collision dialog. Typing the name of an archived member surfaces a new "Archived Member Found" dialog with three actions: Unarchive (reactivates the existing pool entry), Add as new (creates a new active member with the same name), or Cancel (preserves the typed input for editing). The pre-existing duplicate-name dialog for active members is unchanged.',
          'Excel resource plan import auto-unarchive (W5). When an imported row\'s name matches an archived pool member (case-insensitive), the importer now reactivates that member rather than creating a duplicate. Surfaces as a new soft warning W5 ("Archived member \\"X\\" was reactivated because they appeared in the imported resource plan.") via toast. The W5 warning rides the existing ImportWarning discriminated union and is dispatched through the same warningToToastMessage pipeline as W1–W3. W2 (role mismatch) still fires independently if the Excel role differs from the pool role.',
        ],
      },
      {
        title: 'Changed',
        items: [
          'useTeamPool.deletePoolMember return type extended from { ok: boolean; reason?: string } to { ok: boolean; reason?: string; canArchive?: boolean }. The new canArchive signal lets the UI render the inline Archive button without re-deriving membership state. canArchive is true only when the in-use guard fires AND the member is not already archived. Reason copy now explicitly mentions archiving as the alternative path.',
          'PoolMemberTable refactored to a two-band layout (active rows above, archived rows below the dashed divider) with per-row delete-error display. The previous global error banner is replaced with a Fragment-wrapped error <tr> rendered immediately after the offending member\'s main <tr>. The same Fragment pattern is applied to BOTH the active band and the archived band so a delete attempt on an archived member surfaces its error inline next to the right row.',
        ],
      },
      {
        title: 'Storage',
        items: [
          'DATA_VERSION bumped 0.11.0 → 0.12.0. New no-op migration entry follows the v0.9.0 shape exactly (assertArray on teamPool, version stamp). The archived field is optional and defaults to "active" when absent — no backfill is required or desirable. Existing v0.11.0 data round-trips through the migration unchanged except for the version field.',
          'Strict import validator (validatePoolMember) now type-checks the optional archived field: must be boolean if present. Lenient localStorage guard (isValidPoolMemberArray) is intentionally unchanged — basic-shape lenient checks permit unknown fields for back-compat.',
          'No Firestore rules change required. PoolMembers are nested inside the owner-scoped myscrumbudget_settings/{userId} doc with no field-level allowlist; archived rides along with the existing teamPool array.',
        ],
      },
      {
        title: 'Architecture',
        items: [
          'The picker filter (.filter(pm => !pm.archived)) lives ONLY in AllocationGridAddRow — never upstream. Lifting the filter to useTeam, the project page, or resolveAssignments would silently break historical reforecasts: any saved assignment referencing an archived poolMemberId would render as "(Unknown)" because the resolver could no longer find the member in the filtered pool. An inline comment at the filter site warns future refactors not to lift it. Tests in AllocationGrid.test.tsx lock this invariant: an archived member who is also in teamMembers (resolved from a saved assignment) renders normally even while being excluded from the picker.',
        ],
      },
      {
        title: 'Tests',
        items: [
          '811 → 830 passing across 51 test files (+19 net additions). useTeamPool tests cover archive/unarchive state mutation and all four deletePoolMember outcomes (unassigned active, unassigned archived, assigned active with canArchive: true, assigned archived with canArchive: false). team.test.ts adds the historical-integrity proof: an archived member referenced in two reforecasts resolves with full name/role in both. teamResolution.test.ts asserts the archived flag is dropped at the resolver boundary (deep equality, no extraneous keys). AllocationGrid.test.tsx covers picker exclusion, all-archived empty-state, and the archived-row-renders-normally case. validation.test.ts covers archived: true, archived: false, missing field, and non-boolean rejection. migrations.test.ts covers the v0.11.0 → v0.12.0 no-op migration and v0.12.0 idempotency. excelImport.test.ts adds W5 emission and the W1-vs-W5 mutual-exclusion proof (matched archived member must NOT also emit W1, otherwise the importer would create a duplicate).',
        ],
      },
    ],
  },
  {
    version: '0.24.0',
    date: '2026-04-29',
    sections: [
      {
        title: 'Refactored',
        items: [
          'Reforecasts now own their team roster. assignments: ProjectAssignment[] moved from Project to Reforecast — each reforecast becomes a true point-in-time snapshot. Removing a member from the active reforecast no longer rewrites historical reforecasts; the same pool member can be on the team in one reforecast and absent in another. Allocation linkage is preserved because assignment IDs remain stable when reforecasts are cloned (createNewReforecast deep-clones source assignments preserving IDs).',
          'Migration v0.10.0 → v0.11.0 copies the existing project-level assignments verbatim (same IDs) into every existing reforecast that doesn\'t already have its own assignments array. Idempotent on re-run, allocation linkage preserved, no manual fix-up required.',
          'Firestore docToProject() gains a backward-compat read path: legacy docs (schemaVersion: 1, top-level assignments) hydrate into reforecast-scoped assignments on load. New writes use schemaVersion: 2 and never write the top-level field. Per-reforecast assignments win when both legacy and modern fields are present (idempotency).',
          'useTeam hook fully rewritten to mutate only the active reforecast (private withActiveReforecast helper). useTeamPool delete-guard now scans across all reforecasts of all projects to detect in-use pool members.',
          'validateAssignment moved from validateProject to validateReforecast — error paths shift from projects[i].assignments[k] to projects[i].reforecasts[j].assignments[k].',
        ],
      },
      {
        title: 'Added',
        items: [
          'Resource Plan Excel export/import. New collapsible section on the project detail page (below the allocation grid) lets resource managers round-trip the active reforecast\'s allocation grid as an .xlsx file. Powered by exceljs@^4.4.0.',
          'Export writes a "Resource Plan" worksheet with row 1 title (merged), row 2 metadata (project, reforecast, reforecast date, ISO timestamp), row 4 header (Name, Role, then one column per project month as YYYY-MM strings), and data rows with allocation cells in Excel\'s built-in 0% percentage format. Empty allocations export as 0 (rendered "0%"), never blank — resource managers need to see the cell. Freeze panes lock row 4 and the Name/Role columns. A hidden worksheet "_msb_meta" (state: veryHidden) carries a JSON identity tuple ({schema, appVersion, projectId, projectName, reforecastId, reforecastName, generatedAt}) consumed by import.',
          'Import validates the file structure, project identity, header row, and allocation cells. Hard errors block import: E1 (not .xlsx), E2 (missing Resource Plan sheet), E3 (missing/malformed _msb_meta — confirms the file originated from a MyScrumBudget export), E4 (project ID mismatch — prevents importing a different project\'s plan), E5 (header row 4 doesn\'t match expected months), E6 (row missing Name or Role), E7 (non-numeric allocation cell), E8 (allocation outside 0–100), E9 (duplicate Name, case-insensitive). Errors aggregate (not short-circuit) so users see every issue in one alert dialog.',
          'Soft warnings surface as toasts after a successful import, except W4 which is shown in the import-confirm dialog. W1: a new pool member was added (with role match) or with role "Unknown" (when role is not in labor rates — name renders red in AllocationGridRow). W2: an existing pool member\'s role differed in Excel — pool role kept, Excel role ignored. W3: a member was removed from the active reforecast (sibling reforecasts retain them — the snapshot semantics preserved by the Phase 1 refactor). W4: the Excel was exported from a different reforecast than the currently-active one — confirmation dialog includes the source vs. active names.',
          'Allocation interpretation is dual: 0 ≤ v ≤ 1 is treated as a decimal (Excel\'s percentage-formatted cell returns 0.75 for 75%), 1 < v ≤ 100 is treated as a whole-number percentage and divided by 100 (so a hand-typed 75 becomes 0.75). Anything outside 0–100 is a hard E8.',
          'AllocationGridRow renders the role text in red (text-red-600 / dark:text-red-400) when member.role === UNKNOWN_ROLE — a visual cue that the member came from an Excel import and needs a real labor-rate role assigned before cost calculations make sense.',
          'Pale yellow (#FFFF99) input-cell shading on every allocation cell in the exported Resource Plan sheet — financial-modeling convention signaling the edit zone to resource managers. Name and Role columns intentionally unshaded.',
          'New constants in src/lib/constants.ts: RESOURCE_PLAN_SHEET_NAME, RESOURCE_PLAN_META_SHEET_NAME, UNKNOWN_ROLE.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'AllocationGrid Remove Team Member confirmation dialog copy. Was "All allocations for this member across every reforecast will be lost" — incorrect after the v0.24.0 refactor since cascade is now scoped to the active reforecast only. Updated to "Their allocations in this reforecast will be lost. Other reforecasts are not affected."',
        ],
      },
      {
        title: 'Tests',
        items: [
          '775 passing → 811 passing across 51 test files (+36 net additions). v0.11.0 migration tests added covering all four edge cases (project with assignments, project with empty assignments, project missing assignments key, reforecast that already has its own assignments). firestoreUtils tests added for legacy schemaVersion:1 backward compat. Per-reforecast roster independence tests added to team.test.ts. excelExport tests cover header rows, percentage format, freeze panes, hidden meta sheet, merged title rows, and the FFFF99 input-cell fill. excelImport tests cover the happy path round-trip plus E1–E9, W1–W4, allocation interpretation matrix, trailing-blank tolerance, and error aggregation.',
        ],
      },
    ],
  },
  {
    version: '0.23.0',
    date: '2026-04-28',
    sections: [
      {
        title: 'Added',
        items: [
          'Per-chart Copy Image icon in the panel header. Each cost chart on the project detail page (Monthly Cost bar chart and Cumulative Cost line chart) gains an independent Heroicons document-duplicate icon button in the upper-right of its panel header, alongside the chart title. Clicking the button rasterizes the entire panel (rounded border + title + legend + SVG) to a 2x-scale PNG via html2canvas and writes it to the system clipboard via navigator.clipboard.write + ClipboardItem, then fires a success toast. The two buttons are entirely independent — separate useRef on each panel, separate handler, no shared state. The button itself is excluded from the capture by the html2canvas ignoreElements: el.classList.contains(\'copy-image-button\') predicate. Disabled in Firefox (which silently fails on image/png clipboard writes without an about:config opt-in) with an explanatory aria-label',
          'Print button on project detail pages. Page header gains a printer-icon + "Print" muted utility button (Heroicons printer outline, h-4 w-4) between Edit and Delete that calls window.print(). The browser\'s native print dialog opens with a "Save as PDF" destination available on macOS, Windows, and Chrome OS. No new route, no jsPDF dependency, no new test infrastructure — strictly browser-native printing',
          'PrintableReport component (src/components/PrintableReport.tsx) — hidden on screen via Tailwind hidden print:block, visible only in print. Compact 2-page layout: page 1 holds the executive summary (header + status banner + project summary + active reforecast + forecast metrics, all as dense 4-column label/value tables — no bordered tiles); page 2 begins via break-before-page and contains the Monthly Cost chart, Cumulative Cost vs Budget chart (both with forceLightMode={true}), Cost by Period table, and the footer. Header follows SPERT Scheduler\'s pattern: light-grayscale all-caps brand line "MYSCRUMBUDGET™ V0.23.0", project name, window dates, "Reforecast: {name}" scenario line, "Generated {timestamp}" line, and a horizontal rule divider',
          'Colored RAG (Red-Amber-Green) status indicator on the printed report. Renders as "● Status: On Track / At Risk / Over Budget" in green-700 / amber-600 / red-700 respectively (light-only color classes). Prints in actual color thanks to the print-color-adjust: exact rule on .print-report descendants. The EAC value in the Project Summary is also rendered in the matching RAG color so the headline number pops at a glance',
          'forceLightMode prop on MonthlyCostBarChart and CumulativeCostLineChart. Optional boolean (defaults to false) that overrides the useDarkMode() result so SVG inline fill/stroke attributes always render in light-mode colors regardless of the .dark class on <html>. The hook is always called (hooks-rules compliant); only the consumed value is overridden. PrintableReport passes forceLightMode={true} so charts print with their light palette even when the user is browsing the app in dark mode',
          '@media print block in globals.css. Uses display: none on chrome elements (nav, footer, button, [aria-live="polite"], a[href="#main-content"]), the :has(> .print-report) selector to hide siblings of the report inside its parent (class-agnostic — works regardless of the page wrapper className), main > *:not(:has(.print-report)) to hide non-ancestor direct children of <main>, layout reset on body/body>div/main to strip flex constraints so reports flow across pages, -webkit-print-color-adjust: exact + print-color-adjust: exact to prevent ink-saving wash-out, .print-section-keep page-break rule, and @page size: letter; margin: 0.5in. The :has() selectors deliberately do NOT use the (buggy) main:has(.print-report) *:not(.print-report):not(:has(.print-report)) pattern that would have hidden the report\'s own descendants',
          'Dynamic document.title on the project detail page. A useEffect builds the title as `${APP_NAME} for ${project.name} - ${formatDateLong(today)}` using local-time date construction (not toISOString) so the date doesn\'t drift to UTC\'s "tomorrow" on evenings west of GMT. The browser\'s native print page header (when "Headers and footers" is enabled) reflects this title — matches SPERT Scheduler\'s "SPERT Scheduler for Procurement Project - April 28, 2026" pattern. Restores the previous title on unmount or project change',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Tooltip readability on both cost charts (ChartTooltip.tsx). Font text-xs → text-base (12 → 16 px), padding px-2 py-1 → px-3 py-2, width 140 → 220 px. The tooltip now auto-sizes its height based on a new optional lineCount prop (default 2) so the line chart\'s 2-line tooltip ends up ~72 px tall and the bar chart\'s blended-month 4-line variant ends up ~120 px tall — the line chart tooltip no longer floats far above the cursor because of unused vertical space. Vertical positioning is computed as Math.max(0, y - height - 8) so the tooltip\'s bottom edge always sits ~8 px above the hovered point regardless of content size. Tooltips are not printed and not captured by Copy Image — only visible during hover',
          'New dependency: html2canvas@1.4.1 (exact pin, no caret, for build reproducibility). Adds ~50 KB gzipped. Used only for the per-chart Copy Image feature; bundled statically because the cost is acceptable for the chart-bearing project detail route. The export helper (src/components/charts/export-chart.ts) wraps html2canvas with two important workarounds: (1) a neutralizeOklch onclone callback that walks the cloned DOM and rewrites Tailwind v4 modern color functions (oklch, oklab, lab, lch, color-mix, color()) into rgb()/rgba() because html2canvas@1.4.1 cannot parse them; (2) the lazy Promise<Blob> ClipboardItem form, which preserves the original user-gesture context across the html2canvas rasterization step (otherwise Chrome rejects the clipboard write as "not in a user gesture")',
          'CopyImageButton component (src/components/CopyImageButton.tsx) — reusable icon-only button with toast wiring. SSR-safe Firefox detection via typeof navigator !== \'undefined\' guard at module level. Required class hook copy-image-button on the rendered <button> so html2canvas\'s ignoreElements predicate can filter it from the capture',
        ],
      },
      {
        title: 'Tests',
        items: [
          'Baseline unchanged: 762 passing across 49 test files. Implementation is purely additive to the rendering tree — no existing assertions touch the affected props, DOM structure, or computed values. The Copy Image clipboard pipeline and PrintableReport rendering are validated manually in dev (matches SPERT Scheduler precedent for the same feature set)',
        ],
      },
    ],
  },
  {
    version: '0.22.5',
    date: '2026-04-28',
    sections: [
      {
        title: 'Added',
        items: [
          'EVM hover tooltips on the project summary card. The three EVM-coded tiles in the project summary row — Actual Cost, ETC, EAC — now expose the full earned value management term as a native HTML title tooltip on hover: "Actual Cost (AC)", "Estimate to Complete (ETC)", "Estimate at Completion (EAC)". The visible label text is unchanged so the 5-column tile row stays on a single line at every viewport width — an inline-label expansion was evaluated and rejected because the longer strings (26–28 chars) would have wrapped to two lines on a full-screen display while the shorter sibling labels (e.g. "Baseline Budget" at 15 chars) would not, producing visually uneven tile heights. Native title is a zero-layout-impact alternative that surfaces the full term to sighted users hovering for clarification while leaving screen-reader behavior governed by the existing visible labels and the editable tile\'s aria-label. The Baseline Budget and Start/Finish tiles are not EVM-coded and were intentionally left without tooltips',
          'Optional tooltip prop on the local InlineEditableField component (src/features/projects/components/ProjectSummary.tsx) — threads through to a title attribute on the outer container div. Coexists with the existing aria-label="Edit ${label}" (no conflict). Used by the Actual Cost tile to surface "Actual Cost (AC)" without changing the visible label or the inline-edit contract (Enter commits, Escape cancels, focus auto-selects)',
        ],
      },
      {
        title: 'Out of Scope (deliberate, per user direction)',
        items: [
          'Dashboard ProjectCard — keeps the abbreviated EAC: label (space-constrained tile)',
          'CostByPeriodTable — already uses Forecast Subtotal (ETC) / Total (EAC) row labels',
          'Chart legends in MonthlyCostBarChart and CumulativeCostLineChart — stay short ("Actual" / "Forecast")',
          'About page features list — descriptive prose, abbreviations already understood in PM context',
          'ForecastMetricsPanel — already used the expanded Estimate to Complete (ETC) / Estimate at Completion (EAC) labels',
        ],
      },
      {
        title: 'Tests',
        items: [
          'Baseline unchanged: 762 passing across 49 test files. No assertions touched these label strings (verified by grep), and the change is additive (a title attribute) with no visible-text or behavior change',
        ],
      },
    ],
  },
  {
    version: '0.22.4',
    date: '2026-04-26',
    sections: [
      {
        title: 'Added',
        items: [
          'Inline reforecast rename via pencil button. Previously the only way to correct a reforecast name typo was to delete the reforecast and recreate it (which would discard allocations and historical-cost entries). Added a small pencil icon to the right of the reforecast dropdown that swaps the dropdown for a text input in-place — same toolbar slot, no layout shift. Enter commits, Escape cancels, blur commits (matches the existing inline-edit contract used by InlineEditableField, HistoricalCostsTable, and ReforecastNotes). Validation: trim, reject empty, 50-char clamp (matches NewReforecastDialog\'s maxLength={50} for parity). The dropdown is intentionally hidden while editing — switching reforecasts mid-rename is ambiguous, and the user must Enter or Escape first',
          'PencilIcon shared component (src/components/icons/PencilIcon.tsx) — Heroicons-style pencil SVG matching the shape of TrashIcon. Idle muted gray, hover blue (non-destructive). Available for any future rename affordance',
          'updateName operation on useReforecast hook — mutates the active reforecast\'s name field with trim + 50-char clamp + empty/no-op guards inside the hook so all callers (UI today, programmatic in future) get the same guarantees. Appends a reforecast / update changelog entry on commit, mirroring updateHistoricalCosts',
        ],
      },
      {
        title: 'Tests',
        items: [
          'Baseline: 749 → 762 passing across 49 test files (+13, no removals). 8 new toolbar tests (pencil renders/hides, click-to-edit, Enter/Escape/blur commit semantics, empty-input rejection, no-switch-while-editing assertion via select absence). 5 new transformation-style tests for the rename updater logic in reforecast.test.ts',
        ],
      },
    ],
  },
  {
    version: '0.22.3',
    date: '2026-04-26',
    sections: [
      {
        title: 'Reverted',
        items: [
          'Project summary tile label "Actual" → "Actual Cost". The v0.22.0 rename was unintentional and broke alignment with EVM (earned value management) convention, which uses "Actual Cost" as the canonical term for cumulative-cost-incurred-to-date. Restored the original label on the project summary bar. The cumulative chart legend (also touched in v0.22.0) is left as-is for now — separate decision',
        ],
      },
    ],
  },
  {
    version: '0.22.2',
    date: '2026-04-25',
    sections: [
      {
        title: 'Security audit (v0.22.0/v0.22.1 surface area)',
        items: [
          'Targeted security audit of the v0.22.0 Historical Costs Breakdown surface area as left by the v0.22.1 refactor. Two confirmed defects fixed; two lower-severity defense-in-depth items deferred and explicitly tracked in CLAUDE.md',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'F1 — Stale actualsThroughDate / reforecastDate could persist out of project bounds after a timeline tightening. The Timeline Change confirmation dialog detected out-of-range allocations but did not examine reforecast-level date fields or the historicalCosts array. After a user shrunk project.startDate or project.endDate past existing reforecast dates, the stored values silently sat outside project bounds (HTML5 min/max on the inputs is advisory only — it prevents direct entry but does not normalize already-stored values). Calc-engine clipping and the materializeBucketAt range guard tolerated the divergence, but the data invariant ("stored reforecast dates lie within the project window") was broken and the displayed cutoff bucket could include or exclude entries inconsistently with the edit ceiling. Fixed by extracting two pure helpers (computeTimelineChangeSummary, applyTimelineChangeToReforecasts) wired into the project edit page. The apply callback passes the NEW bounds explicitly to the helper, eliminating any sequencing ambiguity. The Timeline Change dialog surfaces all three counts (allocations removed, dates adjusted, historical-cost entries stripped). Date fields are clamped (not cleared) to preserve user intent',
          'F2 — Edit ceiling and display bucket disagreed when out-of-range historical entries were present. commitHistoricalCostEdit filtered "other earlier entries" by month < cutoffMonth only — buildHistoricalCostsView filtered by month >= projectStartMonth && month < cutoffMonth. Result: a stored entry from before the project\'s current start month (e.g., a phantom Jan entry on a project later tightened to start in Feb) did NOT subtract from the displayed cutoff bucket but DID subtract from the edit ceiling. Users saw the displayed sum equal actualCost, then got clamped at a lower-than-expected ceiling when editing an earlier-month row. Fixed by passing projectStartMonth through to commitHistoricalCostEdit and applying the same in-range filter. The negative-bucket clamp itself (Math.max(0, ...)) was already intact in both paths — F2 was a correctness/UX defect, not a security one',
        ],
      },
      {
        title: 'Deferred (tracked in CLAUDE.md)',
        items: [
          'F3 — Migration 0.10.0 does not type-check rebuilt entry fields. Filters scenario entries, then maps surviving entries without asserting e.month is a string or e.cost is a finite non-negative number. No production write path produces malformed entries; deferred as cheap-insurance hardening, not in response to a known exploit',
          'F4 — Strict import validator (validateHistoricalCostEntry) does not reject extra properties on entries. Hand-crafted JSON at version 0.10.0+ could re-introduce source: "scenario"-shaped entries and bypass the cleanup migration (which only runs at version ≤ 0.9.0). Defense-in-depth gap; deferred until a hardening pass',
        ],
      },
      {
        title: 'Cleanup',
        items: [
          'Deleted 46 stale macOS Finder copy artifacts (filenames like routes.d 3.ts, validator 3.ts) from the gitignored .next/ build cache. These were producing a spurious npx tsc --noEmit duplicate-identifier error that hid the (clean) source-level baseline. After deletion, npx tsc --noEmit is 0 errors',
        ],
      },
      {
        title: 'Tests',
        items: [
          'Baseline: 733 → 749 passing across 49 test files (+16, no removals). New file timelineChange.test.ts covers F1 with 14 cases (summary counting, clamping, stripping, immutability, end-to-end scenario including the cutoff-equals-end-date case). 2 new cases appended to historicalCostsView.test.ts cover F2',
        ],
      },
      {
        title: 'Audit posture',
        items: [
          'Confirmed clean (no fix required): input parsing in commitHistoricalCostEdit (NaN/Infinity/negative all collapse to 0); toast firing on cap; DATA_VERSION gating prevents double-application of migrations; the 0.10.0 cleanup filter strips both useForHistory and source: "scenario" correctly; negative-bucket protection via Math.max(0, ...) in both view and edit paths; no production code path writes source or useForHistory (verified by grep); sanitizeCurrency wraps all actualCost/baselineBudget writes; floating-point drift bounded and not exploitable',
        ],
      },
    ],
  },
  {
    version: '0.22.1',
    date: '2026-04-25',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Stale historicalCosts could persist after a cutoff advance under specific over-allocation sequences. When materializeBucketOnAdvance legitimately returned an empty array (because the prior-cutoff bucket evaluated to 0 and there was a stale entry to remove), the call site only conditionally set the field, so the existing stale value inherited via spread persisted. Fixed by treating the helper\'s return as authoritative — set when non-empty, delete (not assign []) when the field was previously present and the helper returned empty. Repro required reducing actualCost to 0 with only a previously-materialized bucket entry stored, then advancing the cutoff. Added two regression scenarios using \'historicalCosts in next\' assertions to prove the key is actually deleted (or never introduced)',
        ],
      },
      {
        title: 'Changed',
        items: [
          'DRY: extracted materializeBucketAt helper. The bucket-computation formula (max(0, actualCost − sum(strictly-earlier entries)) with project-start range guard) was duplicated between materializeBucketOnAdvance (cutoff-advance path) and the inline block in createNewReforecast (copy-from-source path). Both now delegate to a single materializeBucketAt helper in historicalCostsView.ts. materializeBucketOnAdvance becomes a thin wrapper that handles the should-we-materialize-at-all guards. No behavior change — both call sites preserved their existing project-start range-guard semantics',
          'Extracted commitHistoricalCostEdit pure function. The cap-and-upsert logic for inline edits in the Historical Costs Table (over-allocation clamping, no-op skip, entry build) was embedded in the React component. Moved to historicalCostsView.ts as a pure function returning { next, cappedAt } — independently testable without React/toast scaffolding. Component glue shrank to a few lines that route the result to addToast/onUpdate. Existing component tests preserved (they assert externally-observable behavior). Added 7 unit tests for the pure function covering happy path, over-allocation cap, zero-entry removal, no-op detection, and invalid-input coercion',
          'Validator alignment fix: dropped dead !== null defensive checks for optional actualsThroughDate and notes fields in validateReforecast. The type contract uses the optional-field modifier (?) which only allows undefined, but the validator was accepting both undefined and null. No production write path produces null for either field (verified by full-history git log --pickaxe-regex and write-path audit), so no real-world import is affected. The change aligns the validator with the type contract — if a future code path ever produces null, it\'ll fail loudly with a validation error rather than silently passing',
          'Doc clarity: added a comment to Reforecast.startDate documenting the YYYY-MM format. Sibling fields (reforecastDate, actualsThroughDate) already had format comments; the missing one was a small footgun for new contributors',
        ],
      },
      {
        title: 'Type-debt cleanup (test files only)',
        items: [
          'Cleared all 41 pre-existing tsc --noEmit errors across 6 test files. Drift had accumulated across prior sprints whenever a domain type gained a new field but old test fixtures weren\'t updated. None of these errors blocked CI (Next.js production build only typechecks production code, and Vitest doesn\'t enforce strict types). After this cleanup, npx tsc --noEmit produces 0 errors across the repo',
          'Files touched: spreadsheet-1.5.ts fixture, localStorage.test.ts, useGridKeyboard.test.ts, AllocationGrid.test.tsx, ReforecastToolbar.test.tsx, migrations.test.ts. Production code untouched',
        ],
      },
      {
        title: 'Dependencies',
        items: [
          'jsdom 28.0.0 → 28.1.0 (test infrastructure, patch bump, 69 days post-release per the 60-day scrutiny rule). All other minor/patch updates currently available are blocked by the 60-day rule and were intentionally deferred (firebase 12.12.1, vitest 4.1.5, tailwindcss 4.2.4, react 19.2.5, @vitejs/plugin-react 5.2.0, eslint 9.39.4 — none older than 50 days as of release)',
        ],
      },
      {
        title: 'Tests',
        items: [
          'Baseline: 724 → 733 passing across 48 files (+9 new tests, no removals: 2 B1 regression scenarios + 7 R2 unit tests)',
        ],
      },
    ],
  },
  {
    version: '0.22.0',
    date: '2026-04-25',
    sections: [
      {
        title: 'Added',
        items: [
          'Per-month historical cost breakdown under the cost charts on the project detail page. Collapsible table renders one row per month from project start through the cutoff month (driven by actualsThroughDate). Earlier months are user-editable inline numeric inputs; the cutoff-month row is read-only and auto-derives as actualCost minus the sum of earlier-month entries so the column always sums exactly to the project total. Over-allocation attempts clamp to the available ceiling and surface a "Capped at $X" toast. Inputs commit on Enter (matches the Baseline Budget / Actual inline-edit contract from ProjectSummary); Escape cancels and restores the original value',
          'Bucket materialization on copy/advance — when copying a reforecast or advancing the cutoff to a later month, the prior cutoff month\'s effective bucket value is captured as a stored entry so it survives downstream edits. Always overwrites any pre-existing entry at that month (the cutoff row is never user-editable, so any prior entry there is stale by construction). Range-guarded so a cutoff before project start never materializes a phantom entry',
          'Date input range validation — the Reforecast Date and Actuals Through Date inputs now constrain to project start/end via native min/max attributes, preventing out-of-project-range typos from polluting the historical breakdown',
          'New TrashIcon shared component (src/components/icons/TrashIcon.tsx) so all three delete surfaces (dashboard tile, project detail page, reforecast toolbar) draw from a single source of truth',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Monthly cost bar chart is now stacked — actual portion (teal) sits below the forecast portion (blue) per month, and mid-month cutoffs render as two-segment stacks that visualize the actual/forecast split explicitly. Tooltips on blended bars break down Actual / Forecast / Total. The earlier 3-color blended palette (with a tertiary purple for cutoff months) was scrapped in favor of this clearer stacked treatment',
          'Cumulative cost line chart split into two segments — solid teal through any month containing actuals (including the blended cutoff month), dashed blue for the pure forecast trajectory beyond the cutoff. Cumulative chart right margin bumped 16→60 so the "Budget" label fits inside the plot area without clipping',
          'Reforecast dropdown sorted newest-first by reforecastDate desc, with createdAt desc as tiebreaker — quicker navigation in projects with many weekly reforecasts. New Reforecast dialog defaults Copy From to the newest source',
          'Actual Cost tile renamed to Actual on the project summary bar',
          'Reforecast Delete button replaced by an icon-only trash glyph at the far-right edge of the toolbar, past + New Reforecast. Demotes the destructive action visually, keeps + New Reforecast from drifting horizontally as the toolbar widens with the Actuals Through input. Idle muted gray, hover red. Confirmation dialog unchanged',
          'Project Delete button replaced by the same icon-only trash glyph on the project detail page, beside Edit. Same idle/hover semantics, sized one notch larger to balance the taller Edit button',
          'Dashboard tile delete glyph refactored to use the shared TrashIcon component (visual unchanged — same Heroicons trash SVG it was already drawing)',
          'Chart x-axis label fontSize 13→15 and y-offset 16→18 for legibility',
          'Cumulative chart legend "Actuals" → "Actual" for consistency with the bar chart and project summary tile',
        ],
      },
      {
        title: 'Migration',
        items: [
          'DATA_VERSION 0.8.0 → 0.9.0 — additive, no-op for existing data; allows the new optional Reforecast.historicalCosts field',
          'DATA_VERSION 0.9.0 → 0.10.0 — cleanup migration that strips a useForHistory: true flag and historicalCosts entries with source: "scenario" from a scrapped earlier v0.22.0 design that polluted some users\' localStorage during pre-fix testing. Most users will see no change',
        ],
      },
    ],
  },
  {
    version: '0.21.6',
    date: '2026-04-24',
    sections: [
      {
        title: 'Fixed',
        items: [
          'LocalStorageWarningBanner hydration mismatch. The component used a lazy useState initializer with a typeof-window guard intended to be SSR-safe, but the guard actually produced the mismatch: SSR returned false (no banner), first client render returned true (banner present), and React logged a recoverable hydration error on every page load where the banner was eligible to show. Reworked to always initialize visible: false on both SSR and first client render, then flip via useEffect after hydration. No visual change — just silences the console warning and lets the React tree hydrate cleanly on first render',
        ],
      },
    ],
  },
  {
    version: '0.21.5',
    date: '2026-04-24',
    sections: [
      {
        title: 'Fixed',
        items: [
          'v0.21.4 expanded the Reforecast name dropdown floor from min-w-48 (192px) to min-w-64 (256px) — a +64px jump that produced obvious dead space between the selected value and the dropdown chevron on typical short names. Pulled back to min-w-56 (224px, +32px from the original 192px) so the dropdown is modestly wider for longer names without looking comically empty for short ones',
        ],
      },
    ],
  },
  {
    version: '0.21.4',
    date: '2026-04-24',
    sections: [
      {
        title: 'UX',
        items: [
          'Reforecast name dropdown floor width raised from min-w-48 (192px) to min-w-64 (256px). After the v0.21.3 date-input shrinkage left visible slack between the Actuals Through × button and the Delete / "+ New Reforecast" button pair, expanded the scenario dropdown to use some of that slack so longer reforecast names display fully without truncation. Chosen conservatively so the single-line desktop layout from v0.21.3 is preserved',
        ],
      },
    ],
  },
  {
    version: '0.21.3',
    date: '2026-04-24',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Reforecast toolbar date fields actually shrunk this time. Prior v0.21.1 (w-[140px]) and v0.21.2 (w-36 min-w-0 shrink) Tailwind class combinations did not measurably shrink the native date input in practice — either the arbitrary-value class did not compile, or the browser-default min-width dominated. Switched to inline style={{ width: 120, minWidth: 120 }} which is bulletproof against both CSS-compilation and browser-default interference. Each date input is now exactly 120px wide, freeing ~160px of horizontal space for the Delete / "+ New Reforecast" button pair',
          '"+ New Reforecast" and "Delete" buttons received whitespace-nowrap so their labels no longer break into a second line when the toolbar gets tight',
          'Button group received shrink-0 so it holds its width when space gets constrained',
        ],
      },
    ],
  },
  {
    version: '0.21.2',
    date: '2026-04-24',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Reforecast toolbar wrap regression follow-up to v0.21.1. The prior w-[140px] arbitrary-value width on the date inputs was insufficient: the native date input has an intrinsic min-width that can override a declared width, and the flex-wrap container was still pushing Delete + "+ New Reforecast" to a second line on desktop widths. Switched to w-36 min-w-0 shrink (standard utilities + explicit min-width override) and added md:flex-nowrap md:gap-3 to the container so the toolbar stays single-line at ≥768px. Below that breakpoint the layout still wraps gracefully for narrow mobile viewports',
        ],
      },
    ],
  },
  {
    version: '0.21.1',
    date: '2026-04-24',
    sections: [
      {
        title: 'UX',
        items: [
          'Baseline Budget and Actual Cost inline-edit inputs now auto-select their existing value on focus. Clicking to edit and typing immediately replaces the prior number — no more backspacing through the previous value',
          'Reforecast toolbar date inputs (Date, Actuals Through) constrained to 140px. The native date-picker default width left enough slack at common viewport sizes that the Delete + "+ New Reforecast" button pair wrapped to a second line; tightening the two date fields keeps the whole toolbar on one line. Scenario-name dropdown retains its min-w-48 so long reforecast names stay readable',
        ],
      },
    ],
  },
  {
    version: '0.21.0',
    date: '2026-04-23',
    sections: [
      {
        title: 'Added',
        items: [
          'Cloud Storage modal — a lightweight centered-overlay dialog triggered by any click on the auth chip (top-right of every page). Replaces navigating to /settings#cloud-storage to sign in or switch storage modes. Settings retains its Cloud Storage section as a secondary access path',
          'Signed-out modal state shows two side-by-side primary-blue sign-in buttons with full-color Google and Microsoft brand logos. Cloud radio is disabled until the user authenticates',
          'Signed-in-local modal state offers an identity card (normalized display name + email + red "Sign out" link), an enabled Cloud radio, and a "Keep using local storage" button that explicitly closes the modal without changing modes',
          'Signed-in-cloud modal state offers the same identity card plus a Local radio that triggers a switch-to-local confirmation; mode cascade on sign-out is centralized in performSignOutCleanup',
          'Full display-name normalization: Microsoft Azure AD "Last, First MI" format now renders as "First MI Last" in natural reading order. New normalizeDisplayName() utility sibling to the existing getFirstName(), applied at every display surface',
          'Inline SVG <GoogleLogo> and <MicrosoftLogo> brand-mark components in src/components/icons/',
          'Export Attribution and the localStorage-warning toggle now render inside the modal in addition to Settings, so users can adjust adjacent preferences without leaving the dialog',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Auth chip (StorageStatusPill) lost its popover menus in favor of single-click modal-open behavior. All three chip variants — signed-out, signed-in-local, signed-in-cloud — route every click through a shared onOpen prop. Lost behaviors (sign-out button in popover, "Switch to Cloud Storage" direct-link) are preserved inside the modal',
          'Notifications checkbox ("Warn me on startup when using local storage") extracted into a shared LocalStorageWarningToggle component. Settings page and modal both render the same component so toggle state stays in lock-step across surfaces',
          'StorageStatusPill derives mode during render rather than via useEffect(setMode). usePathname() and useAuth() trigger re-render on navigation or auth change; the render-time getStorageMode() read picks up fresh localStorage values. Eliminates a react-hooks/set-state-in-effect pattern',
        ],
      },
      {
        title: 'Tests',
        items: [
          '9 new tests for normalizeDisplayName: Microsoft comma format with and without middle initial, Google format passthrough, single-name passthrough, null/undefined/empty handling, whitespace trimming, and degenerate comma positions (empty last or first segment returns input unchanged)',
          'Total: 671 tests across 44 files (up from 662)',
        ],
      },
    ],
  },
  {
    version: '0.20.2',
    date: '2026-04-23',
    sections: [
      {
        title: 'Added',
        items: [
          'Per-reforecast Notes field — free-text narrative (max 2000 characters) to record why a reforecast exists (scope change, team shift, delay, executive ask, etc.)',
          'Collapsible Notes panel renders directly below the reforecast toolbar. Collapsed by default; the note/document icon fills and a dot indicator appears when a reforecast has content, so context is discoverable at a glance',
          'Live character counter (N / 2000) during editing',
          'Notes roundtrip through JSON export/import and persist independently per reforecast (switching reforecasts surfaces that reforecast\'s own notes)',
        ],
      },
      {
        title: 'Data Model',
        items: [
          'Reforecast.notes?: string added to the domain type',
          'Data version bumped 0.7.0 → 0.8.0; additive migration backfills notes: \'\' on every existing reforecast. Coerces non-string values to empty string',
          'validateAppState extended to reject non-string notes and notes exceeding the 2000-character cap on import',
          'REFORECAST_NOTES_MAX_LENGTH = 2000 centralized in src/lib/constants.ts',
        ],
      },
      {
        title: 'Tests',
        items: [
          '14 new tests across hook, migration, and validation layers (update/truncate/empty/isolation, migration backfill/preserve/coerce, validation accept/reject at boundary)',
        ],
      },
    ],
  },
  {
    version: '0.20.1',
    date: '2026-04-19',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Fixed a latent Rules-of-Hooks violation in CloudStorageSection where a useCallback was declared after an early return. Constant at runtime today (Firebase config is env-derived), but the hoist to above the early return is correct per React\'s invariants',
        ],
      },
      {
        title: 'Maintenance',
        items: [
          'Lint gate cleanup: npm run lint now exits 0. Prior state on main was 35 problems (17 errors, 18 warnings) stemming from new React 19-era rules and miscellaneous unused-variable warnings',
          'Converted 4 useEffect(() => setState(localStorage...)) sites to lazy useState(() => ...) initializers with typeof window guards (page.tsx, settings/page.tsx, LocalStorageWarningBanner, FirstRunBanner)',
          'Pragma-suppressed react-hooks/set-state-in-effect on 5 legitimate external-subscription hooks (useProject, useProjects, useSettings, useTeamPool, useTheme) with inline justification. The rule cannot distinguish cloudSyncBus-driven refetches from cascading renders; useTheme\'s setMounted(true) is the canonical SSR hydration guard. useTheme is flagged as a candidate for a future useSyncExternalStore refactor',
          'Pruned 7 unused type imports from validation.ts and 4 unused imports across test files and components',
          'Replaced 5 as any casts in localStorage.test.ts with narrower as unknown as Record<string, unknown> assertions for the legacy-shape migration tests',
          'Applied prefer-const to 3 let declarations in usaFederalHolidays.ts',
        ],
      },
    ],
  },
  {
    version: '0.20.0',
    date: '2026-04-19',
    sections: [
      {
        title: 'Security',
        items: [
          'Hardened sign-out against cross-user data leakage. A centralized performSignOutCleanup() now cancels pending debounced saves before revoking Firebase credentials, clears per-user localStorage keys (msb:projects, msb:settings, msb:teamPool, msb:changeLog, msb:originRef, msb:exportAttribution, msb:ratesReviewed, msb:hasUploadedToCloud), resets storage mode to local, swaps the delegating repo to localStorage, calls firebaseSignOut inside a try/finally, and reloads the page',
          'try/finally guarantees the page reload fires even if firebaseSignOut rejects (network failure, revoked token), so the user is never left in a partially-cleaned-up state',
          'Local→Cloud migration now reads from the in-memory delegating repo (not a freshly-constructed LocalStorageRepository), closing a cross-user vector where a prior user\'s localStorage residue could be uploaded to a new user\'s Firestore account',
          'Sign-out preserves device-scoped keys: msb-workspace-id, spert_tos_accepted_version, msb:suppressLocalStorageWarning, msb:theme, msb:version, spert_firstRun_seen (documented inline in signOutCleanup.ts)',
          'AuthProvider.signOut now delegates to performSignOutCleanup; CloudStorageSection.handleSignOut and StorageStatusPill.handleSignOut are thin wrappers — no parallel cleanup drift',
          'Debounced saves are now cancellable in bulk via a module-level pendingSaveRegistry (each useDebouncedSave instance self-registers on mount)',
          'Debounced save errors are now caught and logged to console.error instead of becoming unhandled promise rejections',
        ],
      },
      {
        title: 'UX',
        items: [
          'Auth chip now renders four distinct states. Previously, a signed-in user in local mode saw the same "Sign in" chip as a signed-out user — an already-authenticated user staring at a Sign-in button. New signed-in-local state shows avatar + first name + lock icon, with a popover offering "Switch to Cloud Storage" (navigates to /settings#cloud-storage) and "Sign Out"',
          'Clicking "Switch to Cloud Storage" in the chip popover does NOT auto-switch mode; it navigates to the Cloud Storage section where the user explicitly confirms via the existing radio toggle (respects the upload-or-cancel prompt)',
          'First-name extraction (Microsoft "Last, First" vs. Google "First Last") extracted to a shared getFirstName utility — no more duplicated logic across chip branches',
          'Popup sign-in cancellations no longer surface red error banners. Closing the OAuth popup (auth/popup-closed-by-user) or double-clicking the sign-in button (auth/cancelled-popup-request) is now a silent no-op. Blocked popups show an actionable "Pop-up was blocked. Allow pop-ups for this site and try again." message',
          'Cloud Storage section has an id="cloud-storage" anchor for deep-linking from the chip popover',
        ],
      },
      {
        title: 'Technical',
        items: [
          'New src/lib/storage/pendingSaveRegistry.ts — module-level cancel registry for useDebouncedSave instances',
          'New src/lib/auth/signOutCleanup.ts — zero-argument performSignOutCleanup() with load-bearing execution order documented inline',
          'New src/lib/utils/getFirstName.ts — shared "Last, First" / "First Last" display-name parser',
          'StorageStatusPill re-reads storage mode on user changes (not just pathname changes) so sign-in without navigation correctly flips to the new signed-in-local chip branch',
          'CloudStorageSection split confirmUpload (main local→cloud migration, reads via delegating repo) from confirmReupload (re-upload stragglers, reads a fresh LocalStorageRepository — signposted as the only place this is safe)',
          'Added 22 new tests: 5 for pendingSaveRegistry, 10 for getFirstName, 7 for signOutCleanup (including the try/finally reload-on-reject guard). Total: 648 tests',
        ],
      },
    ],
  },
  {
    version: '0.19.1',
    date: '2026-04-09',
    sections: [
      {
        title: 'UX',
        items: [
          'Auth chip is now a single clickable button — avatar, name, divider, and cloud icon form one unified click target',
          'Clicking the signed-in chip opens a lightweight popover showing the user\'s display name, email, and a Sign Out button',
          'Sign Out from the chip mirrors the Settings → Cloud Storage sign-out handler exactly (signs out of Firebase and resets storage mode to Local)',
          'Popover dismisses via Escape key, outside click, or Cancel button; dismissal is disabled while sign-out is in flight to prevent inconsistent state',
          'Signed-out chip remains a single button that navigates to Settings for the sign-in flow',
          'Removed nested <button>/<Link> elements inside the chip to comply with accessibility requirements (one chip, one click target)',
        ],
      },
    ],
  },
  {
    version: '0.19.0',
    date: '2026-04-05',
    sections: [
      {
        title: 'Legal',
        items: [
          'Updated Terms of Service and Privacy Policy to v04-05-2026',
          'Added SPERT® AHP to list of covered apps',
          'Updated effective date to April 5, 2026',
        ],
      },
    ],
  },
  {
    version: '0.18.9',
    date: '2026-04-05',
    sections: [
      {
        title: 'UX',
        items: [
          'Standardized auth chip to Option C split-pill design — matches SPERT Suite convention across all six apps',
          'Signed-in state now shows 26px avatar circle with first initial, first name only (not full name), vertical divider, and cloud icon linking to Settings',
          'Local/signed-out state shows lock icon with "Local only" label, vertical divider, and "Sign in" link to Settings',
          'Suite-standard blue (#0070f3) used for avatar, cloud icon, and sign-in label regardless of app accent color',
        ],
      },
    ],
  },
  {
    version: '0.18.8',
    date: '2026-04-04',
    sections: [
      {
        title: 'UX',
        items: [
          'Added persistent top bar to all pages — shows storage mode (Local/Cloud) and signed-in user in the upper-right corner, consistent with other SPERT Suite apps',
          'StorageStatusPill: gray "Local" pill when using local storage; blue pill with user initial and display name when signed into cloud; amber "Sign in" pill when cloud mode is selected but not authenticated — all states link to Settings',
          'Moved theme toggle (Light/Dark/System) from sidebar bottom to top bar for consistent placement across SPERT Suite apps',
        ],
      },
      {
        title: 'New Components',
        items: [
          'StorageStatusPill (src/components/StorageStatusPill.tsx) — three-state storage/auth indicator with reactive mode detection on navigation',
          'TopBar (src/components/TopBar.tsx) — right-aligned utility bar housing ThemeToggle and StorageStatusPill',
        ],
      },
    ],
  },
  {
    version: '0.18.7',
    date: '2026-04-03',
    sections: [
      {
        title: 'UX',
        items: [
          'Allocation grid row delete buttons (✕) are now gray by default and turn red on hover, reducing visual clutter',
        ],
      },
    ],
  },
  {
    version: '0.18.6',
    date: '2026-04-02',
    sections: [
      {
        title: 'Features',
        items: [
          'Added "Export All Projects" button to Dashboard header for quick JSON export without navigating to Settings',
          'Added localStorage warning banner — amber caution banner on every app load when data is stored locally, session-dismissable via "Got it"',
          'Added Notifications section in Settings with toggle to permanently suppress the localStorage warning banner',
        ],
      },
    ],
  },
  {
    version: '0.18.5',
    date: '2026-03-31',
    sections: [
      {
        title: 'Maintenance',
        items: [
          'Updated Terms of Service and Privacy Policy to v03-31-2026',
          'Updated canonical legal document URLs to spertsuite.com',
          'Updated consent UI text to SPERT® Suite branding',
          'Added License footer link (links to GitHub LICENSE file)',
          'Updated LICENSE project name to SPERT® Suite',
        ],
      },
    ],
  },
  {
    version: '0.18.4',
    date: '2026-03-16',
    sections: [
      {
        title: 'UX',
        items: [
          'Revised first-run notification wording to clarify that using the app implies agreement to Terms of Service and Privacy Policy',
        ],
      },
    ],
  },
  {
    version: '0.18.3',
    date: '2026-03-11',
    sections: [
      {
        title: 'Infrastructure',
        items: [
          'Pinned Node.js >=22 LTS in package.json engines field and .nvmrc for deployment readiness before Node 20 EOL',
          'Aligned @types/node to ^22 to match deployment target',
        ],
      },
    ],
  },
  {
    version: '0.18.2',
    date: '2026-03-11',
    sections: [
      {
        title: 'Security',
        items: [
          'Added 10 MB file size limit on JSON import to prevent memory exhaustion',
          'Replaced isNaN() with Number.isFinite() in RateTable, ThresholdSettings, and AllocationGrid to reject Infinity values',
          'Added min={0} HTML constraint on RateTable number inputs for browser-level enforcement',
          'Added maxLength={100} on PoolMemberTable edit name input for consistency with add form',
          'Strengthened date validation to reject syntactically valid but semantically invalid dates (e.g. 9999-99-99)',
          'Added X-Content-Type-Options, Referrer-Policy, X-Frame-Options, and Permissions-Policy security headers',
        ],
      },
    ],
  },
  {
    version: '0.18.1',
    date: '2026-03-11',
    sections: [
      {
        title: 'Refactoring',
        items: [
          'Extracted keyboard navigation logic from AllocationGrid into dedicated useGridKeyboard hook for better separation of concerns and testability',
          'Moved sanitizeCurrency utility from useReforecast hook to shared format.ts module',
          'Replaced non-null assertion (!) with conditional rendering for AllocationGridAddRow',
        ],
      },
      {
        title: 'Dependencies',
        items: [
          'Updated @vitejs/plugin-react to 5.1.4 (patch)',
          'Updated @types/react to 19.2.14 and @types/node to 24.12.0 (patches)',
        ],
      },
      {
        title: 'Testing',
        items: [
          '626 passing tests across 40 test files (+22 new tests)',
          'New useGridKeyboard hook tests (17 tests: arrow navigation, Enter/Escape/Tab, Delete, digit entry, boundary clamping, readonly guard)',
          'New sanitizeCurrency tests (5 tests: finite values, NaN, Infinity, negative, zero)',
        ],
      },
    ],
  },
  {
    version: '0.18.0',
    date: '2026-03-11',
    sections: [
      {
        title: 'Legal',
        items: [
          'Added Terms of Service and Privacy Policy consent flow',
          'Footer now includes links to Terms of Service and Privacy Policy',
          'First-run banner introduces cloud storage consent for new users',
          'Cloud sign-in gated behind ToS acceptance modal (checkbox required)',
          'Acceptance recorded in Firestore; returning users skip modal',
        ],
      },
    ],
  },
  {
    version: '0.17.1',
    date: '2026-03-10',
    sections: [
      {
        title: 'UX',
        items: [
          'Dashboard empty state replaced with a 3-step Getting Started guide — directs new users to (1) review labor rates in Settings, (2) build the Team Pool, (3) create their first project',
          'Steps show a green checkmark when complete (labor rates reviewed, team members added)',
        ],
      },
      {
        title: 'Bug Fixes',
        items: [
          'Fixed role dropdown in Team Pool showing options in light gray text when opened — options now render in normal text color',
        ],
      },
    ],
  },
  {
    version: '0.17.0',
    date: '2026-03-10',
    sections: [
      {
        title: 'Actuals Through Date (ETC Cutoff)',
        items: [
          'New per-reforecast "Actuals Through Date" field — tells the calc engine where actuals end so ETC excludes already-covered costs',
          'Pre-cutoff months automatically zeroed (fully covered by actuals)',
          'Cutoff month prorated — only workdays after the cutoff date contribute to ETC',
          'Charts, cost table, and all derived metrics (EAC, variance, burn rate) automatically reflect adjusted costs',
          'Date picker with clear button in ReforecastToolbar alongside existing Reforecast Date',
          'Field is optional — undefined means no cutoff (identical to prior behavior); no data migration needed',
        ],
      },
      {
        title: 'Calculation Engine',
        items: [
          'New getEtcStartDate() helper computes cutoff + 1 calendar day',
          'getMonthlyWorkHours() gains optional etcStartDate parameter — additional lower bound on effective start date',
          'Burn rate now uses cost-based active months instead of allocation-based, naturally excluding pre-cutoff months',
          'createNewReforecast() copies actualsThroughDate from source when present',
        ],
      },
      {
        title: 'Testing',
        items: [
          '604 passing tests across 39 test files (+20 new tests)',
          'New getEtcStartDate tests (day+1 logic, month/year boundaries)',
          'New getMonthlyWorkHours tests with etcStartDate (pre-cutoff, cutoff partial, post-cutoff, combined with holidays)',
          'New calculateProjectMetrics tests with actualsThroughDate (zeroed pre-cutoff, prorated mid-month, burn rate adjustment)',
          'New createNewReforecast tests for actualsThroughDate copy behavior',
        ],
      },
    ],
  },
  {
    version: '0.16.3',
    date: '2026-03-10',
    sections: [
      {
        title: 'Copyright & Attribution',
        items: [
          'Added copyright headers to all 134 source files (TS, TSX, CSS, MJS) with appropriate comment syntax per file type',
          'Added author attribution block to top of LICENSE file — identifies William W. Davis, MSPM, PMP as original author with repository link',
          'Appended Section 7 additional terms to LICENSE — attribution preservation and UI notice preservation requirements per GNU GPL v3',
          'Added Copyright & Attribution Standing Instructions to CLAUDE.md — ensures all future sessions maintain copyright headers on new files',
        ],
      },
      {
        title: 'About Page',
        items: [
          'Updated "Your Data & Privacy" section to "Your Data & Storage" — now documents both Local Storage (default) and Cloud Storage (optional) modes, matching the pattern used across the SPERT suite',
          'Added Import & Export subsection for clearer data portability guidance',
        ],
      },
    ],
  },
  {
    version: '0.16.2',
    date: '2026-03-10',
    sections: [
      {
        title: 'Security Hardening',
        items: [
          'Removed unsafe-eval from Content Security Policy script-src directive',
          'Added server-side email format validation in project sharing before Firestore query',
          'Reduced email enumeration in sharing error messages — no longer reveals whether an email exists in the system',
          'Updated minimatch (ReDoS fix), rollup (path traversal fix), and ajv (ReDoS fix) to patched versions',
        ],
      },
    ],
  },
  {
    version: '0.16.1',
    date: '2026-03-10',
    sections: [
      {
        title: 'Bug Fixes',
        items: [
          'Fixed mode switch (local/cloud) not refreshing hooks or setting up cloud sync listeners — all mode switch paths now reload the page to ensure correct data source',
          'Fixed ensureProfile overwriting createdAt timestamp on every sign-in — now only sets createdAt on first profile creation',
          'Removed redundant sign-in error AlertDialog (inline error display is sufficient)',
        ],
      },
      {
        title: 'Refactoring',
        items: [
          'Extracted shared Firestore collection name constants to src/lib/firebase/collections.ts — eliminates duplication across 4 files',
          'Extracted pure utility functions (buildTeamSnapshot, stripUndefined, docToProject) from firestoreRepo.ts to src/lib/storage/firestoreUtils.ts for independent testability',
          'Cleaned up useCloudSync.ts — removed dead beforeunload handler and unnecessary initializedRef guard',
          'Moved deleteField to static import in sharing.ts for proper tree-shaking',
        ],
      },
      {
        title: 'Testing',
        items: [
          '584 passing tests across 39 test files (+16 tests)',
          'New test file: firestoreUtils.test.ts — 13 tests for buildTeamSnapshot, stripUndefined, docToProject',
          'New tests for resolveAssignments teamSnapshot fallback (shared project viewing)',
        ],
      },
    ],
  },
  {
    version: '0.16.0',
    date: '2026-03-10',
    sections: [
      {
        title: 'New Feature: Firebase Cloud Storage',
        items: [
          'Optional cloud storage via Firebase Firestore — sync data across devices and browsers',
          'Firebase Authentication with Google and Microsoft SSO sign-in',
          'Cloud Storage section in Settings — toggle between Local and Cloud modes with one-click migration',
          'Local-to-cloud migration with upload confirmation, cleanup prompt, and re-upload detection',
          'Real-time sync via Firestore onSnapshot — changes propagate across browser tabs automatically',
          'Project sharing — owners can invite editors and viewers by email address',
          '"Shared" badge on dashboard project cards for projects with multiple members',
          'Team snapshot embedding — shared project viewers see correct team member names without needing them in their pool',
        ],
      },
      {
        title: 'Architecture',
        items: [
          'Delegating repository wrapper — repo.ts forwards calls to active implementation (local or cloud) with zero hook refactoring',
          'Firestore repository implementing full Repository interface with merge-safe saves and ownership-aware creates',
          'Cloud sync event bus (cloudSyncBus) for decoupled real-time update propagation',
          'Echo prevention via hasPendingWrites in onSnapshot listeners',
          'HMR-safe Firebase initialization with memoryLocalCache',
          'User-friendly Firebase error mapping (sanitizeFirebaseError)',
          'Storage mode persistence (msb:storageMode localStorage key)',
          'Separate createProject vs saveProject — only createProject sets owner/members fields',
        ],
      },
      {
        title: 'New Files',
        items: [
          'src/lib/firebase/config.ts — Firebase initialization with HMR guard',
          'src/lib/firebase/auth.ts — Authentication (Google, Microsoft SSO, profile management)',
          'src/lib/firebase/errors.ts — Error code to user-friendly message mapping',
          'src/lib/firebase/cloudSyncBus.ts — Pub/sub event bus for real-time sync',
          'src/lib/firebase/sharing.ts — Project member management (add/remove by email)',
          'src/lib/storage/firestoreRepo.ts — Full Firestore Repository implementation',
          'src/lib/storage/storageMode.ts — Storage mode getter/setter',
          'src/components/AuthProvider.tsx — React context for Firebase auth state',
          'src/components/CloudSyncProvider.tsx — Activates onSnapshot listeners',
          'src/hooks/useCloudSync.ts — Firestore real-time subscription management',
          'src/features/settings/components/CloudStorageSection.tsx — Cloud storage UI in Settings',
          'src/features/projects/components/SharingSection.tsx — Project sharing UI',
          'firestore.rules — Firestore security rules for spert-suite project',
          'firebase.json — Firebase project configuration',
        ],
      },
      {
        title: 'Bug Prevention',
        items: [
          'Incorporated 13 critical bug prevention patterns from 4 completed SPERT suite migrations',
          'Data-loss guard: empty cloud results never overwrite non-empty local data',
          'Debounced save cancel() method added alongside existing flush()',
          'Collision detection during import with try/catch for PERMISSION_DENIED on non-existent docs',
          'CSP headers updated for Firebase domains (script-src, frame-src, connect-src)',
        ],
      },
      {
        title: 'Testing',
        items: [
          '568 passing tests across 38 test files (+20 tests, +4 test files)',
          'New test files: sanitizeFirebaseError, cloudSyncBus, storageMode, delegating repo wrapper',
        ],
      },
    ],
  },
  {
    version: '0.15.2',
    date: '2026-03-09',
    sections: [
      {
        title: 'Documentation',
        items: [
          'Quick Reference Guide — PDF download link added to About page (hosted on GitHub, not bundled with Vercel deployment)',
        ],
      },
    ],
  },
  {
    version: '0.15.1',
    date: '2026-03-02',
    sections: [
      {
        title: 'UX Improvements',
        items: [
          'Duplicate team member warning — adding a member with the same name shows a confirmation dialog (Cancel / Add Anyway)',
          '$0/hour labor rates — infrastructure roles that cost nothing to a project can now be added for resource planning',
          'Allocation grid member dropdown sorted alphabetically by name for faster scanning and type-ahead filtering',
          'Tighter Team Pool table layout — reduced row spacing and constrained width for better readability on large monitors',
        ],
      },
    ],
  },
  {
    version: '0.15.0',
    date: '2026-02-22',
    sections: [
      {
        title: 'Data Integrity',
        items: [
          'Hook flush consistency — useSettings and useTeamPool now expose flush(), matching useProject pattern',
          'Unmount cleanup on all pages with pending saves — Settings, Team Pool, Project Detail, and Edit Project pages flush debounced saves on navigation',
        ],
      },
      {
        title: 'Code Quality',
        items: [
          'Decomposed AllocationGrid (701 lines) into 4 focused sub-components: AllocationGridHeader, AllocationGridRow, AllocationGridSummaryRows, AllocationGridAddRow',
          'Deleted 7 macOS duplicate files ("file 2.ext" artifacts)',
        ],
      },
      {
        title: 'New Features',
        items: [
          'Toast notification system — auto-dismissing success/error/info toasts for export, import, bulk holiday add, and project delete operations',
          'Skeleton loading screens — shimmer placeholders on Dashboard, Project Detail, Edit Project, Team Pool, and Settings pages',
          'Keyboard shortcuts help modal — press Ctrl+? or click "Keyboard Shortcuts" in sidebar to view all allocation grid and global shortcuts',
        ],
      },
      {
        title: 'New Components & Hooks',
        items: [
          'ToastProvider + useToast (src/components/Toast.tsx)',
          'Skeleton, SkeletonProjectCard, SkeletonProjectDetail (src/components/Skeleton.tsx)',
          'ShortcutsDialog (src/components/ShortcutsDialog.tsx)',
          'useKeyboardShortcut (src/hooks/useKeyboardShortcut.ts)',
          'AllocationGridHeader, AllocationGridRow, AllocationGridSummaryRows, AllocationGridAddRow (src/features/reforecast/components/)',
        ],
      },
      {
        title: 'Testing',
        items: [
          '548 passing tests across 34 test files (+111 tests, +10 test files)',
          'New component tests: BaseDialog, Toast, Skeleton, ShortcutsDialog, ProjectForm, ReforecastToolbar, AllocationGrid',
          'New hook tests: useSettings, useTeamPool',
        ],
      },
    ],
  },
  {
    version: '0.14.0',
    date: '2026-02-20',
    sections: [
      {
        title: 'New Features',
        items: [
          'Export attribution — new section in Settings for attaching name and identifier to JSON exports for team workflow traceability',
          'Workspace reconciliation tokens — exports include _originRef and _storageRef for cross-session data provenance tracking and localStorage hydration recovery',
          'Export pipeline diagnostics — dataset maintains a lightweight _changeLog of structural operations for client-side telemetry',
        ],
      },
      {
        title: 'Technical',
        items: [
          'New localStorage key msb-workspace-id for deterministic workspace binding',
          'Workspace utilities in src/lib/storage/fingerprint.ts for identity, changelog, and attribution management',
          'Import preserves _originRef and _changeLog from source data for provenance chain continuity',
        ],
      },
    ],
  },
  {
    version: '0.13.0',
    date: '2026-02-03',
    sections: [
      {
        title: 'Accessibility & UX Polish',
        items: [
          'Replaced browser window.confirm() in Holiday Calendar with styled ConfirmDialog',
          'Replaced browser alert() and confirm() in Data Export/Import with styled dialogs',
          'Added unique ARIA IDs to BaseDialog for accessibility compliance (useId)',
          'Added scope="col" to all table headers for screen reader compatibility',
        ],
      },
      {
        title: 'New Components',
        items: [
          'AlertDialog — informational dialog for error/success messages (non-destructive variant of ConfirmDialog)',
        ],
      },
    ],
  },
  {
    version: '0.12.0',
    date: '2026-02-03',
    sections: [
      {
        title: 'Security Hardening',
        items: [
          'Deep validation for imported JSON — validates nested structures (reforecasts, allocations, assignments)',
          'Type guards in migration functions — throws descriptive errors instead of silent data corruption',
          'Runtime type validation on localStorage reads with optional validator callbacks',
          'Storage quota error detection — throws user-friendly error when localStorage is full',
          'Text input length limits — project names (150), member names (100), holiday names (100), role names (50)',
        ],
      },
      {
        title: 'Codebase Improvements',
        items: [
          'New validation utility module (src/lib/utils/validation.ts)',
          'StorageQuotaError class for explicit quota handling',
          'Theme init script documented with STORAGE_KEYS reference',
          '437 passing tests across 24 test files',
        ],
      },
    ],
  },
  {
    version: '0.11.0',
    date: '2026-02-02',
    sections: [
      {
        title: 'Dark Mode Toggle',
        items: [
          'Three-state theme toggle (Light / Dark / System) in sidebar',
          'Theme preference persisted in localStorage',
          'No flash of wrong theme on page load (blocking script in <head>)',
          'Tailwind v4 class-based dark mode via @custom-variant directive',
          'System preference mode tracks OS changes in real time',
        ],
      },
      {
        title: 'Allocation Grid UX',
        items: [
          'One-click add member \u2014 select from dropdown to immediately add (no extra "Add" button)',
          'Enter/Return in edit mode saves value and moves cursor down with wrap-around',
        ],
      },
      {
        title: 'US Federal Holidays',
        items: [
          'Bulk-add US Federal Holidays for 2026, 2027, 2028 (11 holidays per year)',
          'Observed date rules (weekend → nearest weekday)',
          'Duplicate detection skips already-added holidays',
        ],
      },
      {
        title: 'Bug Fixes',
        items: [
          'Fixed ThemeToggle SSR hydration mismatch (mounted guard in useTheme)',
          'Fixed useDarkMode returning true when user chose light mode but OS was dark',
          'Fixed RateTable using array index as React key (editing wrong row after deletion)',
          'Fixed reorderAssignments unsafe non-null assertion',
          'Fixed SettingsForm discount rate missing upper bound validation',
        ],
      },
      {
        title: 'Refactoring',
        items: [
          'Extracted shared date formatters (formatDateSlash, formatDateLong, formatDateMedium) to format.ts',
          'Extracted shared chart colors (getChartColors) to svg-utils.ts',
          'Extracted changelog data to changelogData.ts (page dropped from 424 to 63 lines)',
          'ProductivityWindowPanel now uses shared CollapsibleSection',
        ],
      },
      {
        title: 'Housekeeping',
        items: [
          'Deleted 4 stale duplicate files (macOS " 2" copies)',
          '437 passing tests across 24 test files',
        ],
      },
    ],
  },
  {
    version: '0.10.0',
    date: '2026-02-02',
    sections: [
      {
        title: 'Dependencies',
        items: [
          'Updated react and react-dom from 19.2.3 to 19.2.4',
          'Updated @vitejs/plugin-react from 5.1.2 to 5.1.3',
          'Updated @types/node from ^20 to ^24 (matching Node.js 24 LTS runtime)',
          'Updated jsdom from ^27.4.0 to ^28.0.0',
          'Cleaned up extraneous native addon packages',
          'All dependencies at latest stable versions for JFrog vulnerability scan compliance',
        ],
      },
      {
        title: 'Testing',
        items: [
          '387 passing tests across 21 test files (unchanged)',
        ],
      },
    ],
  },
  {
    version: '0.9.0',
    date: '2026-02-01',
    sections: [
      {
        title: 'Traffic-Light Dashboard',
        items: [
          'Three-state traffic-light status on dashboard project tiles (Green/Amber/Red)',
          'Status derived from variance percentage against configurable thresholds',
          'Colored EAC value with status indicator and text label ("On Track" / "At Risk" / "Over Budget")',
          'Traffic-light thresholds configurable in Settings > Dashboard Thresholds',
          'Traffic-light coloring applied to EAC on project detail page summary bar',
        ],
      },
      {
        title: 'Refactoring',
        items: [
          'Consolidated 3 delete dialogs into a single reusable ConfirmDialog component',
          'Extracted drag-to-reorder logic into a generic useDragReorder hook',
          'Extracted collapsible section pattern into a shared CollapsibleSection component',
          'Removed dashboard arrow-key reorder buttons (drag handles are sufficient)',
          'Sticky sidebar navigation on desktop',
        ],
      },
      {
        title: 'Architecture',
        items: [
          'TrafficLightThresholds type added to Settings with data migration v0.7.0',
          'Pure getTrafficLightStatus() and getTrafficLightDisplay() calculation functions',
          'Deleted 3 redundant dialog components and 2 stale untracked files',
        ],
      },
      {
        title: 'Testing',
        items: [
          'Traffic-light status and display tests',
          'Holiday subtraction and productivity window integration tests for calculateProjectMetrics',
          'generateId utility tests',
          '387 passing tests across 21 test files',
        ],
      },
    ],
  },
  {
    version: '0.8.0',
    date: '2026-01-31',
    sections: [
      {
        title: 'Holiday Calendar',
        items: [
          'Global holiday calendar in Settings \u2014 non-work days subtracted from workday calculations',
          'Holiday CRUD table with inline editing, delete confirmation, and date auto-fill',
          'Collapsible Settings sections (Labor Rates, Holiday Calendar) with chevron toggle and count badges',
        ],
      },
      {
        title: 'Allocation Grid',
        items: [
          'Sortable "Team Member" column header (cycles None \u2192 Name A\u2192Z \u2192 Role\u2192Name)',
          'Inline drag handles (\u2839) for manual row reorder',
          'Sticky name column with z-index layering for cell selection outlines',
        ],
      },
      {
        title: 'UX',
        items: [
          'Reforecast dropdown widened with min-w-48',
          'Form input UX polish: placeholder styling, submit guard, numeric clearing',
        ],
      },
    ],
  },
  {
    version: '0.7.0',
    date: '2026-01-30',
    sections: [
      {
        title: 'Architecture',
        items: [
          'Moved Baseline Budget from project-level into each Reforecast for per-snapshot budget tracking',
          'Added Reforecast Date \u2014 user-editable date recording when the reforecast was prepared',
          'Data migration v0.5.0 moves baselineBudget into all reforecasts, derives reforecastDate from createdAt',
          'Dashboard project tiles now show metrics from the most-recent reforecast (by date)',
          'New getMostRecentReforecast() helper with date sort and createdAt tie-breaking',
        ],
      },
      {
        title: 'UX',
        items: [
          'Baseline Budget is now inline-editable in the project summary bar (click to edit)',
          'Reforecast Date picker appears alongside the reforecast dropdown in the toolbar',
          'Switching reforecasts updates Baseline Budget, variance, budget ratio, and chart budget line',
          'Creating a reforecast copies the source budget; date always defaults to today',
        ],
      },
    ],
  },
  {
    version: '0.6.0',
    date: '2026-01-30',
    sections: [
      {
        title: 'Architecture',
        items: [
          'Moved Actual Cost from project-level into each Reforecast for point-in-time cost snapshots',
          'Data migration v0.4.0 moves existing actualCost into the active reforecast',
          'Every new project auto-creates a Baseline reforecast with $0 actual cost',
          'Projects without reforecasts receive a synthetic Baseline during migration',
        ],
      },
      {
        title: 'UX',
        items: [
          'Actual Cost is now inline-editable in the project summary bar (click to edit)',
          'Switching reforecasts updates Actual Cost, EAC, charts, and cost table',
          'Removed Actual Cost from the project create/edit form',
          'Creating a reforecast from an existing one copies its Actual Cost',
        ],
      },
    ],
  },
  {
    version: '0.5.0',
    date: '2026-01-29',
    sections: [
      {
        title: 'Calculation Engine',
        items: [
          'Replaced fixed "Working Hours per Month" setting with workday-based calculation engine',
          'Available hours derived from actual weekdays (Mon\u2013Fri) \u00D7 8 hours/day',
          'Partial first/last months clipped to project start/end dates for accurate cost calculation',
          'A 2-day project now correctly calculates 16 hours instead of 160',
          'Removed "Working Hours per Month" input from Settings page',
        ],
      },
      {
        title: 'UX',
        items: [
          'Confirmation dialog for team member removal from allocation grid',
          'Empty team pool shows link to Team Pool page instead of dead-end dropdown',
          'Consistent add-member experience in allocation grid',
        ],
      },
      {
        title: 'Architecture',
        items: [
          'Data migration v0.3.0 strips deprecated hoursPerMonth from stored settings',
          'New countWorkdays() and getMonthlyWorkHours() date utilities',
          'HOURS_PER_DAY = 8 constant replaces configurable hoursPerMonth setting',
        ],
      },
      {
        title: 'Testing',
        items: [
          'New workday utility tests (countWorkdays, getMonthlyWorkHours)',
          'Recomputed all golden-file regression test values for workday-based engine',
          '224 passing tests across 16 test files',
        ],
      },
    ],
  },
  {
    version: '0.4.0',
    date: '2026-01-29',
    sections: [
      {
        title: 'Bug Fixes',
        items: [
          'Last reforecast deletion guard \u2014 prevents deleting the only reforecast',
          'Negative budget/actual cost validation with 3-layer protection (HTML, JS clamp, submit)',
          'Import now runs data migrations before persisting (fixes stale-format imports)',
          'Fixed empty-state early return hiding the "+ Add member" control in allocation grid',
        ],
      },
      {
        title: 'Accessibility',
        items: [
          'Skip-to-content keyboard link (hidden until Tab-focused)',
          'Color-only information remediation \u2014 Unicode indicators (\u25B2/\u25BC) and text labels on variance, ratio, and EAC',
          'Keyboard-accessible project reordering (move up/down buttons alongside drag handle)',
        ],
      },
      {
        title: 'UI/UX',
        items: [
          'Mobile-responsive sidebar navigation with hamburger menu',
          'Empty states with dashed borders and hint text across allocation grid, team pool, and metrics panel',
          'Confirmation dialog for reforecast deletion (replaces inline Yes/No)',
        ],
      },
      {
        title: 'Testing',
        items: [
          'Edge-case tests: zero-budget projects, single-month projects, orphaned assignments, productivity windows',
          'Import/export round-trip and migration-on-import tests',
          '204 passing tests across 15 test files',
        ],
      },
    ],
  },
  {
    version: '0.3.0',
    date: '2026-01-29',
    sections: [
      {
        title: 'Reforecasts',
        items: [
          'Create, switch, and delete reforecasts for any project',
          'Copy allocations from a prior reforecast when creating a new one',
          'Default copy-from selection is the most recently added reforecast',
        ],
      },
      {
        title: 'Productivity Windows',
        items: [
          'Define date-ranged productivity factors that adjust hours and cost',
          'Day-weighted blending for months that span window boundaries',
          'Productivity is a calculation overlay \u2014 stored allocations are never mutated',
        ],
      },
      {
        title: 'Dashboard & UX',
        items: [
          'Drag-to-reorder project tiles on the Dashboard',
          'Auto-focus project name field on New Project form',
          'End date calendar defaults to start date + 1 business day',
          'Currency fields display formatted values ($327,160) and switch to raw input on edit',
          'Team Pool: add-member form moved above the member list, sorting by name or role',
        ],
      },
      {
        title: 'Charts & Metrics',
        items: [
          'Cumulative cost chart now includes actual cost (EAC trajectory)',
          'ETC (Estimate to Complete) added to project summary bar',
        ],
      },
      {
        title: 'Bug Fixes',
        items: [
          'Fixed stale data when navigating away from project edit (debounced save flush)',
          'Fixed productivity factor day-weighted blending calculation',
        ],
      },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-01-29',
    sections: [
      {
        title: 'Global Team Pool',
        items: [
          'Centralized team member management at /team with add, edit, and delete',
          'In-use guard prevents deleting team members assigned to projects',
          'Project assignments via pool picker in the allocation grid',
        ],
      },
      {
        title: 'Calculation Engine',
        items: [
          'Full calculation engine: ETC, EAC, variance, budget ratio, burn rate, NPV',
          'Golden-file spreadsheet parity tests ensuring math matches the original Excel',
        ],
      },
      {
        title: 'Charts',
        items: [
          'SVG monthly cost bar chart',
          'SVG cumulative cost line chart',
        ],
      },
      {
        title: 'Architecture',
        items: [
          'Data migration system with MigrationGuard component',
          'Repository pattern with async interface for future backend support',
          'Debounced save hook for responsive UI with batched persistence',
        ],
      },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-01-28',
    sections: [
      {
        title: 'Initial Release',
        items: [
          'Settings page with labor rates, hours/month, and discount rate configuration',
          'JSON export/import for data portability',
          'Project CRUD with dashboard and project detail pages',
          'Allocation grid with inline editing, multi-cell selection, and drag-to-fill',
          'Dark mode support',
          'localStorage-based persistence',
        ],
      },
    ],
  },
];
