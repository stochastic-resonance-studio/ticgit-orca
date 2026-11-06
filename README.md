# TicGit UI for VS Code

A VS Code front end for TicGit, the git-native ticket system: ticket list, kanban board, detail drawer, filters, sub-issue tree, dependencies, saved views, sync. It ports the JetBrains "TicGit UI" plugin. The `ti` CLI stays the single source of truth; the extension never reads or writes ticket storage itself.

Vocabulary (Ticket, State, Status, Root) is in [`CONTEXT.md`](CONTEXT.md). Two deliberate architecture decisions are in [`docs/adr/`](docs/adr/). Upstream sync point with the JetBrains plugin is tracked in [`docs/jetbrains-sync.md`](docs/jetbrains-sync.md).

## Requirements

- VS Code 1.106 or newer, with the built-in **Git** extension enabled (`git.enabled`). Ticket Roots come from it.
- Node.js 22 and [pnpm](https://pnpm.io) (`corepack enable` picks the version pinned in `package.json`), to build from source.
- The `ti` CLI, version 0.4.1 or newer (developed against 0.4.1). Check with `ti --version`.
  - The extension looks for `ti` in the `ticgit.binaryPath` setting, then on `PATH`, then in common install directories such as `~/.cargo/bin`. A VS Code launched from the desktop often lacks `~/.cargo/bin` on `PATH`; the fallback covers that.
- Optional: `gh` (GitHub CLI), only for **Import from GitHub**.

## Get the code and build

```sh
pnpm install --frozen-lockfile
pnpm build       # bundles src/ into dist/extension.js
```

## Try it: Extension Development Host

Fastest way to run and debug.

1. Open this folder in VS Code.
2. Press **F5** (Run and Debug, configuration **Run Extension**). It runs `pnpm: build` first, then opens a second VS Code window with the extension loaded.
3. In that new window, open a folder that is a git repository with TicGit initialized (see [Create a test repository](#create-a-test-repository)).
4. Open the Side view: click the **TicGit** item in the status bar, or open the secondary side bar (**Ctrl+Alt+B**) and pick TicGit. It lives in the secondary side bar, not the Activity Bar; to give it more room, use VS Code's **View: Toggle Maximized Secondary Side Bar**.

After changing code, run `pnpm build` and reload the development window (**Developer: Reload Window**), or stop and press F5 again. Webview HTML, CSS and JS live in `media/`; use **TicGit: Reload View** to rebuild just the page.

## Install a VSIX locally

Use this to try the packaged extension in your normal VS Code.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm package     # writes ticgit-ui.vsix
code --install-extension ticgit-ui.vsix
```

Or in VS Code: **Extensions** view, `...` menu, **Install from VSIX...**, pick `ticgit-ui.vsix`. Reload the window afterwards. The extension ID is `scual.ticgit-ui`.

To remove it: `code --uninstall-extension scual.ticgit-ui`.

CI (`.gitlab-ci.yml`) also builds this VSIX on every push and keeps it as a pipeline artifact for 30 days, so you can download one instead of building.

## Create a test repository

Use a scratch repository, not one you care about, when trying writes.

```sh
mkdir /tmp/ticgit-demo && cd /tmp/ticgit-demo
git init
git config user.email you@example.com && git config user.name "You"
ti init
ti new --title "First ticket"
ti new --title "Second ticket"
```

Open `/tmp/ticgit-demo` in the development window (or your normal window if you installed the VSIX). The two tickets should appear in the list.

**Sync** and **Push** need a meta remote, and are disabled with a tooltip until one is configured. **Import from GitHub** is disabled unless `gh` is installed.

## What to check by hand

Automated tests cover the extension host. The web page (list, board, drawer, forms) is forked from the JetBrains plugin ([sync status](docs/jetbrains-sync.md)) and is not unit tested, so click through it:

- List shows Tickets; toggle Open / Closed / All; search; sort; assignee ("Me") and tag filters.
- Open a Ticket: drawer shows description, metadata, comments. Change State, assign, set points, add a comment, check it out.
- **New Ticket** form, and editing several fields in one save.
- Board: drag a card to another column; drag a blocked card and confirm the warning dialog appears (setting `ticgit.blockedDragPolicy`).
- Sub-issues and dependencies: create, unlink, drill into a sub-issue badge.
- Run `ti new --title "From terminal"` in a terminal: the view refreshes by itself (setting `ticgit.watchGitMeta`).
- Switch color theme (light, dark, high contrast): the UI follows it.
- Open a multi-root workspace with two repositories: a Root selector appears.
- **TicGit: Open in Editor** opens the same UI in a tab. The status bar item shows the open Ticket count; clicking it toggles the view.
- Disable the Git extension, or point `ticgit.binaryPath` at a bad path, or open the folder in Restricted Mode: each shows its own empty state.

Commands (Command Palette, category **TicGit**): Refresh, Sync, Push, Import from GitHub, New Ticket, Open in Editor, Reload View. There are no default keybindings.

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `ticgit.binaryPath` | empty | Path to `ti`. User settings only; a workspace cannot override it. |
| `ticgit.watchGitMeta` | `true` | Refresh automatically when ticket data changes. |
| `ticgit.defaultView` | `list` | `list` or `board`. |
| `ticgit.defaultListTree` | `true` | Show the list as a sub-issue tree. |
| `ticgit.defaultGroupByEpic` | `false` | Group the board by epic swimlanes. |
| `ticgit.blockedDragPolicy` | `WARN` | `WARN`, `ALLOW` or `BLOCK` when moving a blocked card. |
| `ticgit.showRelationshipBadges` | `true` | Sub-issue progress and blocked badges. |

Changes apply live, without reloading.

## Automated tests

```sh
pnpm typecheck   # tsc --noEmit
pnpm test        # vitest run, whole suite
pnpm exec vitest run test/bridge.writes.test.ts   # one file
```

Tests drive the extension host through its webview bridge with a fake command runner and a thin fake of the `vscode` API, and assert on posted messages, notifications and the exact `ti` arguments.

`test/ti.integration.test.ts` runs the same bridge against a real `ti` in a temporary git repository (its own temp `HOME`, no remote, never syncs or pushes). It is skipped automatically when `ti` is not on `PATH`.

## Troubleshooting

- **Empty view, "ti not found"**: put `ti` on `PATH` or set `ticgit.binaryPath` in user settings. A path that is set but not executable is treated as not found; it is never silently replaced by another `ti`.
- **Empty view, Git disabled**: enable `git.enabled` in settings.
- **Nothing happens, "trust this workspace"**: the extension does not run `ti` in Restricted Mode. Trust the workspace.
- **A failure notification**: full `ti` stderr is in **View, Output, TicGit**.
- **View is blank or broken**: run **TicGit: Reload View**.
