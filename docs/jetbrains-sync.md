# JetBrains Sync Point

This working note tracks the synchronization status between the VS Code extension frontend (`media/`) and its upstream origin, the JetBrains plugin (`ticgit-jetbrains`).

The frontend was originally forked from the JetBrains plugin's `ticgit.html/.css/.js` webview (see [ADR-0001](adr/0001-fork-frontend-no-shared-package.md)).

## Last-Synced Commit

- **Synced commit**: `12c1c19` (`12c1c190cb60a9a04b5321cf21093b7a51a49039`)
- **Ported delta**: `535d914..12c1c19` (0.5.4 created dates, 0.6.0 right-click context menu, 0.6.1 resizable list/detail split and autorefresh detail fixes; tickets `6a8802`, `47315b`, `3662f8`, `d24805`, recorded in `ebe6f6` under spec `82b07e`)
- **Previous delta**: `9690a61..535d914` (0.5.3 list row layout: quick-actions on the sub-line, close button disabled not hidden)
- **Earlier delta**: `53380e5..9690a61` (tickets `4f1eae`, `c5af65`, `01eea3`, `909ec8`, `039486`, under spec `ac9315`)
- **Earlier delta**: `54e240e..53380e5` (tickets `692da4`, `b31e9a`, `6c4b6d`, `d449a1`, `89bcec`, `e1d31f`, `b77885`, `b4c4f4`, `7d6ec6`, `30ae11`, under spec `8bb06c`)
- **Earlier delta**: `ceb44e4..54e240e` (tickets `4d408a`, `53123a`, `72f66e`, recorded in `503747` under epic `5c6f44`)

To inspect changes introduced in JetBrains since this commit:

```sh
git -C ../ticgit-jetbrains log 12c1c19..HEAD -- src/main/resources/toolwindow src/main/kotlin
```

Generic form for any `<sha>`:

```sh
git -C ../ticgit-jetbrains log <sha>..HEAD -- src/main/resources/toolwindow src/main/kotlin
```

## `ti` CLI Sync Point

The extension shells out to `ti`, so changes in the `ticgit` repo (`../ticgit`) can change what it parses. Last reviewed: `42ef9d2` (nine commits past `v0.4.1`, 2026-11-06). Inspect what is new with `git -C ../ticgit log 42ef9d2..HEAD`.

Reviewed delta and what it meant here:

- `64dfdc7` changed `ti history --json` to `{action, field, value, by, at}`. The parser reads both shapes (ticket `cb9074`).
- `b778e5d`, `8c6c696`, `36a9366`: `ti sync` and `ti push` retry on non-fast-forward and run the `ti verify` gate on each attempt, and now fail with `PushRejected` or `VerifyFailed`. Both get friendly text (ticket `534284`). The `pulled`, `updated` and `push_retries` fields of `ti sync --json` / `ti push --json` are surfaced in the Sync and Push toasts and the Output channel (ticket `0352e0`). Extension-ahead: the JetBrains plugin still shows a fixed success toast, and no port is planned.
- `42ef9d2`: `ti next` picks open sub-issues before their parent. Inherited through `ti next --json`; no extension change.
- `6d3112f`, `343c113`, `0dc9b86`: `ti hook` exit status, `ti reindex` auto-backfill, and ghost-ticket cleanup in `verify`/`reindex`. CLI-only, nothing to port. `ti push --no-verify` is deliberately not exposed.

## How the Baseline Was Found

If the sync point ever goes stale or untracked:

1. The initial baseline was identified by finding the closest diff between `media/ticgit.js` and the commit history of `src/main/resources/toolwindow/ticgit.js` in the JetBrains repository.
2. The closest commit was `ceb44e4` (version 0.2.6 with the badge-count fix; the earlier release commit `a2789215` was 0.2.5).
3. For future reference: to locate an unknown baseline, run `git -C ../ticgit-jetbrains log -p -- src/main/resources/toolwindow/ticgit.js` and compare function signatures or run `git diff` against previous revisions to find the commit where the common frontend logic had minimal divergence before VS Code-specific bridge/theming changes.

## Not-Ported List

The following JetBrains-specific components and changes are intentionally excluded from the VS Code extension:

1. **CI / Jenkins**: `.gitlab-ci.yml` and `Jenkinsfile` pipeline configurations tailored to JetBrains plugin builds.
2. **Sentry Error Monitoring**: JetBrains plugin Sentry error reporting integration.
3. **JDK and IDE Configs**: Gradle wrapper, JVM targets, IntelliJ IDEA run configurations (`.run/`), and JetBrains SDK dependencies.
4. **`ticgit` Skill Docs**: Agent skills documentation specific to the JetBrains plugin development setup.
5. **`setStatus` Removal**: The JetBrains plugin removed a dead `setStatus` client method. The VS Code extension never implemented `setStatus` (there is no `ti status` CLI command; ticket status is derived from State as documented in `CONTEXT.md`), so there was no counterpart to remove.
6. **Polling auto-refresh (JetBrains 0.4.0)**: JetBrains refreshes its tool window on a timer (`RefreshPolicy`, the persisted auto-refresh settings and their settings UI, commits `f676671`, `654b589`, `ed492de`, `42f44d8`, `f734e22`, `a35a9c4`). The VS Code extension keeps the view live with a file-system watcher on the git-meta files plus a refresh when the view regains focus (ticket `e05235`), so a polling timer would duplicate it.
7. **JetBrains release/changelog commits**: `ce5dcf6`, `333bc45`, `0b127f6`, `53380e5` are not applicable (the VS Code repo's `CHANGELOG.md` tracks its own releases, not JetBrains').
8. **JS-rendered hover tooltips (JetBrains `019b45f`)**: JCEF off-screen rendering ignores native `title`, so JetBrains renders tooltips in JS. VS Code webviews show native `title` tooltips, so the icons port (ticket `909ec8`, under spec `ac9315`) deliberately deviates: it keeps the `title` attributes and adds no JS tooltips.
9. **JetBrains release/changelog commits (0.5.0 to 0.5.2)**: `749a297`, `28ead38`, `c0a661c`, `9690a61` are not applicable.
10. **App-wide native context-menu suppression (JetBrains `15b8933`, `bf98778`)**: JetBrains suppresses the native right-click menu everywhere and then re-adds Copy/Paste exceptions. A VS Code webview's native menu is only Cut/Copy/Paste, which is useful in the drawer, comment box and code fields, so only list rows and board cards suppress it (ticket `47315b`, under spec `82b07e`).
11. **JetBrains release/changelog commits (0.5.4 to 0.6.1)**: `e215470`, `1525a70`, `12c1c19`, plus the JetBrains changelog entries `dc09474` and `30af990`, are not applicable. Nothing is published from this repo; the VS Code `CHANGELOG.md` has an Unreleased section instead.
12. **JetBrains design, plan and spec documents**: `393bdac`, `ab96aec`, `f593af0`, `7324275` live under the JetBrains `docs/` folder and describe its own implementation. They are a reference for intent only.

Note: the `ti next` ordering change (`deferred`/`backlog` tags, `--include-deferred`) and `ti hook` live in the `ti` repo and are not yet in JetBrains, so VS Code only inherits the ordering from the CLI (spec `ac9315`).

## Sync Procedure for Future Ports

When syncing new changes from JetBrains:

1. Run the delta command above to list commits affecting `src/main/resources/toolwindow` (web UI) and `src/main/kotlin` (host bridge).
2. Port frontend HTML/CSS/JS changes into `media/`, preserving VS Code theming (`--vscode-*` variables) and the VS Code message-posting bridge.
3. Port or adapt any supporting host commands in `src/` and cover them with tests in `test/`.
4. Run verification (`pnpm test`, `pnpm typecheck`, `pnpm build`).
5. Update the last-synced commit SHA in this document as the final step.
