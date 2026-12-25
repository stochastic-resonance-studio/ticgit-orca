# TicGit for VS Code

A VS Code front end for TicGit, the git-native ticket system. Ports the JetBrains "TicGit UI" plugin; the `ti` CLI stays the source of truth for tickets.

## Language

**Ticket**:
A unit of tracked work stored in the repository's git metadata and read and written only through `ti`.
_Avoid_: Issue, task (except "sub-issue", the `ti` term for a child Ticket)

**State**:
The precise lifecycle value of a Ticket (`new`, `assigned`, `in-progress`, `blocked`, `review`, `resolved`, `wontfix`, `duplicate`, `invalid`). Users change it.
_Avoid_: Status (a different concept), stage

**Status**:
The coarse open/closed value `ti` assigns to a Ticket from its State. Users filter by it but never set it directly.
_Avoid_: State (a different concept), category

**Root**:
A git repository the extension operates on, as reported by VS Code's built-in Git extension. A workspace can have several.
_Avoid_: Repo root, workspace folder, project

**Side view**:
The TicGit UI as shown in VS Code's secondary side bar, where it lives by default. Distinct from the editor tab that "Open in Editor" opens, which shows the same UI wherever the user places it.
_Avoid_: Sidebar (VS Code has a primary and a secondary one), panel (VS Code's bottom area, a different thing)

**Current Ticket**:
The one Ticket `ti` has checked out for the user to work on. Checkout, Next and Close change it.
_Avoid_: Active ticket, selected ticket (use Selection for the UI notion)

**Selection**:
The Ticket whose detail the list view shows. A purely UI notion, independent of the Current Ticket; clearing it (Esc) changes nothing in `ti`. Actions from a Ticket's context menu act on the Ticket right-clicked, not on the Selection.
_Avoid_: Current Ticket, active ticket, open ticket

**Close**:
The action that sets a Ticket's State to `resolved`, and so its Status to `closed`, records who closed it, and clears the Current Ticket.
_Avoid_: Resolve (that is the State value), Done

**Delete**:
The action that permanently removes a Ticket and its whole sub-issue subtree from the repository's ticket metadata. Unlike Close, it cannot be undone and leaves no record.
_Avoid_: Remove, Close (a different concept)

**Initialized**:
A Root whose repository holds `ti`'s ticket metadata store, created by `ti init`. An empty ticket list does not show it: an uninitialized Root and an initialized one with no Tickets both list nothing. Independent of whether the Root has a sync remote.
_Avoid_: Ready (collides with the `ready-for-agent` triage tag), set up

**Sync**:
The action that pulls the remote's Tickets, merges them into the local ones, then pushes the merged result back. Distinct from a push on its own, which sends local changes without pulling first. A Sync that reports success means every local change is on the remote.
_Avoid_: Upload, publish, refresh (that only re-reads local Tickets)

**Managed Root**:
A Root whose Tickets another tool manages, as a marker file (`.ticgit-ui.json`) at its top says. TicGit UI reads it as usual, and refuses every operation the marker does not allow before running `ti`. Commands typed in a terminal are not affected.
_Avoid_: Locked, read-only (the marker may allow some writes), restricted (that is an untrusted workspace)
