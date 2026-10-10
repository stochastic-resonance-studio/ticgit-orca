# Changelog

## [Unreleased]

### Added

- Created dates: list rows and board cards show a relative age ("3d ago"), and the detail drawer shows the created date with its creator. Hovering a date shows the full timestamp. Tickets with no created date show nothing.
- Right-click context menu on list rows and board cards with every ticket action (Open, Change status, Assign, Set priority, Set points, Add sub-issue, Set parent, Add dependency, Remove from parent, Delete ticket), grouped and with icons. The kebab (⋮) now opens the same list. The menu acts on the right-clicked ticket, not on the selection.
- Draggable divider between the list and the detail pane in list view. The list is wide (70%) with nothing selected and narrow (44%) with a ticket open; drag the divider to retune either ratio for the session. Esc clears the selection and widens the list again (it still closes menus, popovers and overlays first, and does nothing while typing).

## [0.1.0]

First public release. Ports the JetBrains "TicGit UI" plugin up to its 0.5.3 release: ticket list, kanban board, detail drawer, filters, sub-issue tree, dependencies, saved views and sync, on top of the `ti` CLI.
