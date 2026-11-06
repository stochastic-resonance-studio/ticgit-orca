# Changelog

## [Unreleased]

### Changed

- The TicGit view now lives in VS Code's secondary side bar instead of the Activity Bar, where it can be maximised. There is no longer a TicGit icon in the Activity Bar: open it from the status bar item, or open the secondary side bar (Ctrl+Alt+B) and pick TicGit. Requires VS Code 1.106 or newer.

### Added

- Created dates: list rows and board cards show a relative age ("3d ago"), and the detail drawer shows the created date with its creator. Hovering a date shows the full timestamp. Tickets with no created date show nothing.
- Right-click context menu on list rows and board cards with every ticket action (Open, Change status, Assign, Set priority, Set points, Add sub-issue, Set parent, Add dependency, Remove from parent, Delete ticket), grouped and with icons. The kebab (⋮) now opens the same list. The menu acts on the right-clicked ticket, not on the Selection.
- Draggable divider between the list and the detail pane in list view. The list is wide (70%) with no Selection and narrow (44%) with one; drag the divider to retune either ratio for the session. Esc clears the Selection and widens the list again (it still closes menus, popovers and overlays first, and does nothing while typing).
- Clicking the id in a ticket's detail copies the full ticket id to the clipboard. Ids on list rows and board cards still copy on double-click.

### Fixed

- Sync and Push explain two failures `ti` 0.4.x now reports instead of claiming success: another clone kept pushing during the push ("run Sync again"), and the local ticket store failing `ti verify` ("run `ti reindex`").
- A ticket's History in the detail drawer shows who made each change and what kind of change it was again. `ti` 0.4.x changed the JSON `ti history` prints; the extension reads both the new and the old shape.
- A background refresh no longer makes a ticket's detail jump to the top or blank an unsent comment, code or custom-field text. Actions that redraw the detail (such as loading history) keep scroll position and unsent text, relation chips still refresh when a linked ticket changes, and the board's detail overlay no longer takes focus on refresh.

## [0.1.0]

First public release. Ports the JetBrains "TicGit UI" plugin up to its 0.5.3 release: ticket list, kanban board, detail drawer, filters, sub-issue tree, dependencies, saved views and sync, on top of the `ti` CLI.
