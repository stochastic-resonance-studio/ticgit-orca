# Fork the JetBrains web front end instead of sharing a package

The VS Code extension copies the JetBrains plugin's `ticgit.html/.css/.js` webview UI and owns its copy; there is no shared `ticgit-webui` package, submodule or npm dependency between the two repos. Both are solo, separately released projects with different theming (`--vscode-*` variables vs IDE-injected tokens) and host bridges, so a shared package would couple their releases for little gain. The cost is that fixes and features must be ported by hand, and the two front ends will drift.

## Considered Options

- Shared `ticgit-webui` package consumed by both plugins: rejected, it requires restructuring the JetBrains repo and coupling release cycles.
- This repo as source of truth with JetBrains pulling from it: rejected for the same coupling.

## Sync Point

The current synchronization status with the JetBrains upstream repository, delta inspection commands, and list of unported features are documented in [`docs/jetbrains-sync.md`](../jetbrains-sync.md).
