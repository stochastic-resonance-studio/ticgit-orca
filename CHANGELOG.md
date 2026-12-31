# Changelog

## v0.5.0 - 2026-12-31

### Features

- open the panel at the ticket another plugin asks for (ticket f61bb1)
- format a ticket's comments as Markdown, as its description is (ticket a883f8)

### Fixes

- reload for a request that arrives during a load and names a newer ticket (ticket f61bb1)
- resend a state skipped while a failing post of it was in flight (ticket ceb11b)
- skip posting a state identical to the last one the page got (ticket ceb11b)
- name what was being copied when a copy fails, and the Linux tools it needs
- orca: recover when Orca drops a chunk of a large message (ticket 783a5e)

## v0.4.0 - 2026-12-25

### Features

- refuse changes a repository's managing tool does not allow (ticket 665659)

### Fixes

- orca: report a clipboard tool's exit code when it quits before reading

## v0.3.3 - 2026-12-16

### Fixes

- watch: ignore ti's WAL side files in the live-refresh watcher
- orca: find the Wayland socket when the plugin host has no WAYLAND_DISPLAY

## v0.3.2 - 2026-12-16

### Fixes

- plugin: sync orca-plugin.json version with the release tag

## v0.3.1 - 2026-12-16

### Fixes

- orca: settle clipboard copy on Linux, copy ticket title on click

## v0.3.0 - 2026-12-15

### Features

- port TicGit UI from VS Code to an Orca plugin

## v0.2.0 - 2026-11-06

### Features

- report pulled tickets and push retries in Sync and Push toasts (ticket 0352e0)

## v0.1.0 - 2026-11-06

### Features

- friendly text for push-rejected and verify-gate sync failures (ticket 534284)
- move TicGit view to secondary sidebar and add single-click ID copy functionality
- draggable list/detail splitter with Esc-to-deselect (JetBrains 0.6.1)
- right-click context menu on rows and cards (JetBrains 0.6.0)
- show created dates on rows, cards and drawer (JetBrains 0.5.4)
- list row layout, quick-actions on sub-line and disabled close (JetBrains 0.5.3)
- icon sprite and icons on every button (ticket 909ec8)
- inline quick-actions on list rows and priority chip on board cards (ticket 01eea3)
- nested sub-issue tree, relation status dots and Markdown descriptions (ticket c5af65)
- delete a Ticket, close-guard text and --depends-on (ticket 4f1eae)
- record JetBrains sync point 53380e5 (ticket 30ae11)
- code reviews panel (ticket 7d6ec6)
- writeups panel (ticket b4c4f4)
- manage users mailmap from tool window (ticket b77885)
- import source picker for github and linear (ticket e1d31f)
- edit code uri and custom metadata in drawer (ticket 89bcec)
- stats dashboard in overflow menu (ticket d449a1)
- ticket change history in the drawer (ticket 6c4b6d)
- double-click ticket id to copy it (ticket b31e9a)
- initialized root detection and in-panel init (ticket 692da4)
- port page fixes and mine toggle (ticket 72f66e)
- next ticket picking, checkout, and jump (ticket 53123a)
- close ticket from list row and drawer (ticket 4d408a)
- open the UI in an editor tab sharing the host with the sidebar
- palette commands, status bar and Reload View
- sync, push and GitHub import with prerequisite probes
- live refresh watcher on each Root's git dir
- live-applied UI settings pushed to the webview
- manage sub-issue and dependency links from the bridge
- kanban board blocked-drag warning via native modal
- saved views and current user in state, saveView and deleteView
- create and batched-edit forms
- single-field writes with native notifications
- ticket detail drawer with refresh-on-change
- resolve ti binary and gate on workspace trust
- discover Roots from the built-in Git extension
- walking skeleton, ticket list over a fake-able runner

### Fixes

- read the ti 0.4 history JSON shape (ticket cb9074)
- background refresh leaves the shown detail alone (JetBrains 0.6.1)
- review follow-ups for the JetBrains 0.5 port (ticket ac9315)
- review follow-ups for the JetBrains port (ticket 8bb06c)
- page reads Ticket Status, not State, for everything that means open/closed
- watch only the files ticket data lives in, not every top-level git file
- name a partial tag update; run the extension on the workspace side
- an explicit ticgit.binaryPath that is not executable means ti not found
- address review of walking skeleton

## [Unreleased]

### Changed

- The TicGit view now lives in VS Code's secondary side bar instead of the Activity Bar, where it can be maximised. There is no longer a TicGit icon in the Activity Bar: open it from the status bar item, or open the secondary side bar (Ctrl+Alt+B) and pick TicGit. Requires VS Code 1.106 or newer.

### Added

- Created dates: list rows and board cards show a relative age ("3d ago"), and the detail drawer shows the created date with its creator. Hovering a date shows the full timestamp. Tickets with no created date show nothing.
- Right-click context menu on list rows and board cards with every ticket action (Open, Change status, Assign, Set priority, Set points, Add sub-issue, Set parent, Add dependency, Remove from parent, Delete ticket), grouped and with icons. The kebab (⋮) now opens the same list. The menu acts on the right-clicked ticket, not on the Selection.
- Draggable divider between the list and the detail pane in list view. The list is wide (70%) with no Selection and narrow (44%) with one; drag the divider to retune either ratio for the session. Esc clears the Selection and widens the list again (it still closes menus, popovers and overlays first, and does nothing while typing).
- Clicking the id in a ticket's detail copies the full ticket id to the clipboard. Ids on list rows and board cards still copy on double-click.
- Sync reports what the pull brought in ("N new, M updated ticket(s)."), with the ticket titles in the TicGit Output channel (Open Output on the toast), and Sync and Push say when the remote changed during the push and TicGit merged and retried. Reads `ti sync --json` / `ti push --json`, so it needs ti 0.4.1 or newer.

### Fixed

- Sync and Push explain two failures `ti` 0.4.x now reports instead of claiming success: another clone kept pushing during the push ("run Sync again"), and the local ticket store failing `ti verify` ("run `ti reindex`").
- A ticket's History in the detail drawer shows who made each change and what kind of change it was again. `ti` 0.4.x changed the JSON `ti history` prints; the extension reads both the new and the old shape.
- A background refresh no longer makes a ticket's detail jump to the top or blank an unsent comment, code or custom-field text. Actions that redraw the detail (such as loading history) keep scroll position and unsent text, relation chips still refresh when a linked ticket changes, and the board's detail overlay no longer takes focus on refresh.

## [0.1.0]

First public release. Ports the JetBrains "TicGit UI" plugin up to its 0.5.3 release: ticket list, kanban board, detail drawer, filters, sub-issue tree, dependencies, saved views and sync, on top of the `ti` CLI.
