# JetBrains Sync Point

This working note tracks the synchronization status between the VS Code extension frontend (`media/`) and its upstream origin, the JetBrains plugin (`ticgit-jetbrains`).

The frontend was originally forked from the JetBrains plugin's `ticgit.html/.css/.js` webview (see [ADR-0001](adr/0001-fork-frontend-no-shared-package.md)).

## Last-Synced Commit

- **Synced commit**: `535d914` (`535d9148b5fad7d83366dece282d030554fefb94`)
- **Ported delta**: `9690a61..535d914` (0.5.3 list row layout: quick-actions on the sub-line, close button disabled not hidden)
- **Previous delta**: `53380e5..9690a61` (tickets `4f1eae`, `c5af65`, `01eea3`, `909ec8`, `039486`, under spec `ac9315`)
- **Earlier delta**: `54e240e..53380e5` (tickets `692da4`, `b31e9a`, `6c4b6d`, `d449a1`, `89bcec`, `e1d31f`, `b77885`, `b4c4f4`, `7d6ec6`, `30ae11`, under spec `8bb06c`)
- **Earlier delta**: `ceb44e4..54e240e` (tickets `4d408a`, `53123a`, `72f66e`, recorded in `503747` under epic `5c6f44`)

To inspect changes introduced in JetBrains since this commit:

```sh
git -C ../ticgit-jetbrains log 535d914..HEAD -- src/main/resources/toolwindow src/main/kotlin
```

Generic form for any `<sha>`:

```sh
git -C ../ticgit-jetbrains log <sha>..HEAD -- src/main/resources/toolwindow src/main/kotlin
```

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
7. **JetBrains release/changelog commits**: `ce5dcf6`, `333bc45`, `0b127f6`, `53380e5` are not applicable (the VS Code repo has no changelog).
8. **JS-rendered hover tooltips (JetBrains `019b45f`)**: JCEF off-screen rendering ignores native `title`, so JetBrains renders tooltips in JS. VS Code webviews show native `title` tooltips, so the icons port (ticket `909ec8`, under spec `ac9315`) deliberately deviates: it keeps the `title` attributes and adds no JS tooltips.
9. **JetBrains release/changelog commits (0.5.0 to 0.5.2)**: `749a297`, `28ead38`, `c0a661c`, `9690a61` are not applicable.

Note: the `ti next` ordering change (`deferred`/`backlog` tags, `--include-deferred`) and `ti hook` live in the `ti` repo and are not yet in JetBrains, so VS Code only inherits the ordering from the CLI (spec `ac9315`).

## Sync Procedure for Future Ports

When syncing new changes from JetBrains:

1. Run the delta command above to list commits affecting `src/main/resources/toolwindow` (web UI) and `src/main/kotlin` (host bridge).
2. Port frontend HTML/CSS/JS changes into `media/`, preserving VS Code theming (`--vscode-*` variables) and the VS Code message-posting bridge.
3. Port or adapt any supporting host commands in `src/` and cover them with tests in `test/`.
4. Run verification (`pnpm test`, `pnpm typecheck`, `pnpm build`).
5. Update the last-synced commit SHA in this document as the final step.
