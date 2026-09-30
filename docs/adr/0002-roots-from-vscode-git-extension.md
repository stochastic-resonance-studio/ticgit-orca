# Discover Roots through the built-in `vscode.git` extension

The extension gets its Roots from the `vscode.git` API (`git.repositories` and its open/close events) and declares it as a hard `extensionDependencies` entry, instead of porting the JetBrains plugin's two-level `.git` directory scan. This gives accurate, live discovery across multi-root workspaces, submodules and worktrees. When Git is disabled (`git.enabled: false`) the view shows an empty state that points at the setting; there is deliberately no fallback scan, so there is only one discovery path to test and maintain. This departs from JetBrains parity on purpose.

## Considered Options

- Port the 2-level `.git` scan: rejected, misses live repo changes and duplicates what VS Code already tracks.
- Scan as a fallback when Git is unavailable: rejected, two discovery paths that can disagree.
- Follow the active editor's repository: rejected, the selected Root would change implicitly mid-edit.
