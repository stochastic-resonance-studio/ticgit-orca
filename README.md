# TicGit UI for Orca

An [Orca](https://github.com/stablyai/orca) plugin for [TicGit](https://github.com/schacon/ticgit), the git-native ticket system: ticket list, kanban board, detail drawer, filters, sub-issue tree, dependencies, saved views, sync. The `ti` CLI stays the single source of truth; the plugin never reads or writes ticket storage itself.

This is an unofficial, independent GUI client. It is not affiliated with or endorsed by the TicGit project or its authors.

## Install

In Orca, open **Settings → Plugins**, search for **TicGit UI** and install it. From a terminal:

```sh
orca plugin install stochastic-resonance-studio/ticgit-orca
```

The plugin runs a Node worker that starts `ti`, so Orca asks you to approve it once, listing what it is granted: read your workspaces, show notifications, own its settings. You need the `ti` CLI installed (see [Requirements](#requirements)).

## Free, private, no tracking

The plugin is free, with no paid features. It collects no analytics or telemetry and makes no network requests of its own; the only network access comes from the `ti` and `gh` commands you ask it to run (Sync, Push, Import from GitHub), using your own Git and GitHub credentials. Released under the [MIT License](LICENSE.txt).

## Origin

It is a port of Scual's VS Code extension ([gitlab.com/Scual/ticgit-vscode](https://gitlab.com/Scual/ticgit-vscode), the `upstream` remote), which ports the JetBrains "TicGit UI" plugin. Everything in `src/cli`, `src/service`, `src/host`, `media/ticgit.*` and `test/` is upstream code, unchanged apart from the manifest tests (now on `orca-plugin.json`) and [managed repositories](#managed-repositories); only the Orca adapter is new.

Vocabulary (Ticket, State, Status, Root) is in [`CONTEXT.md`](CONTEXT.md).

## How it maps onto Orca

| VS Code extension | Orca plugin |
| --- | --- |
| `extension.ts`, `vscodeHostEnv.ts` | `src/orca/worker.ts`, `src/orca/orcaHostEnv.ts` (a `trusted-worker`, Node) |
| Webview in the secondary side bar | `media/panel.html`, an HTML sidebar panel (`whenHidden: keep`) |
| `acquireVsCodeApi().postMessage` | `media/orca-bridge.js`: `orca.plugin.request('ticgit.in')` in, `orca.panels.post('ticgit.out')` back (split in `ticgit.chunk` parts above Orca's 256 KiB post limit) |
| Roots from the `vscode.git` extension | The focused Orca workspace's folder (`workspace.readContext` + `workspace.list`, live on `workspace.changed`); local workspaces only |
| `ticgit.*` settings | Orca Settings → Plugins → TicGit UI (same keys, same defaults) |
| Modal `showWarningMessage` | An in-page confirm dialog (Orca frames have no native modal) |
| Notifications with buttons, "TicGit" Output channel | Orca desktop notifications without buttons; `ti` stderr in `orca plugin logs` |
| Status bar item | `contributes.statusBarItems`; click = Refresh |
| VS Code file watcher on git-meta | `fs.watch` (recursive) on the git dir |
| Workspace Trust | Orca's plugin approval |

## Requirements

- Orca 1.4.291 or newer.
- The `ti` CLI (`ti --version`). The plugin looks for it in the **Path to ti** setting, then on `PATH`, then in common install directories such as `~/.cargo/bin`.
- Optional: `gh`, only for **Import from GitHub**.
- Optional: a clipboard tool, only for click-to-copy of a ticket's id and title; nothing else needs one. On Linux, install one of `wl-copy` (Wayland), `xclip` or `xsel`; the plugin tries them in that order. macOS (`pbcopy`) and Windows (`clip`) ship theirs.
- To develop: Node.js 22+ and pnpm (`corepack enable`).

## Managed repositories

A tool that keeps its own records about tickets can stop TicGit UI from changing them behind its back. It puts a `.ticgit-ui.json` at the top of the repository:

```json
{
  "managed": {
    "by": "planner",
    "message": "Tickets here change state only through planner. Notes and tags are fine.",
    "allow": ["comment", "tag"],
    "url": "https://example.com/planner"
  }
}
```

| Field | Meaning |
| --- | --- |
| `by` | The tool's name. Required. |
| `message` | What you read when TicGit UI refuses something. Required. |
| `allow` | The `ti` commands TicGit UI may still run, such as `comment`, `tag`, `state` or `sync`. Default: none. |
| `url` | Shown after the message. Optional. |

Reading always works. Everything else the panel does is refused before `ti` runs, unless `allow` lists its command: moving, closing, creating, deleting, nesting and checking out tickets, but also Sync, Push, imports, saved views, users, writeups and reviews. The view reloads, so a dragged card goes back, and the board's column headers show a lock.

An edit that changes several fields runs one command per field and stops at the first one that is refused.

A file that cannot be read this way is reported once and ignored. The marker guards against accidents in this panel, not against `ti` in a terminal.

## Develop

```sh
pnpm install --frozen-lockfile
pnpm types        # writes .orca/types (Orca CLI typings)
pnpm build        # regenerates media/panel.html from media/ticgit.body.html
pnpm typecheck
pnpm test         # upstream + adapter unit tests (vitest)
orca plugin test . --json   # also loads the worker as Orca does and runs it against a real `ti`
orca plugin validate . --json
```

Load it into the running Orca app with hot reload:

```sh
orca plugin dev watch . --check --json
```

The first load stops with `approval_required` (exit 3) and lists what the plugin is granted: it runs a Node worker with your user's access (it runs `ti`), reads your workspaces, shows notifications and owns its settings. Re-run with the `--approve <fingerprint>` it prints. Then open the **TicGit** panel in the sidebar of a workspace whose repository has TicGit initialized, or `orca plugin open local.ticgit-ui --panel ticgit`.

## Syncing with upstream

```sh
git fetch upstream
git merge upstream/main
```

Conflicts land only where the VS Code shell was removed (`src/vscode`, `src/webview`, `package.json` contributions). After a front-end change in `media/`, run `pnpm build`. The JetBrains → VS Code sync point is still tracked in [`docs/jetbrains-sync.md`](docs/jetbrains-sync.md).
