# Publishing the Extension

TicGit UI ships to two registries from the same `.vsix`:

- **Visual Studio Marketplace** for VS Code.
- **Open VSX** for VSCodium and other forks. VSCodium cannot use the Marketplace.

## One-time setup

### Visual Studio Marketplace

1. Create a free Azure DevOps organization at <https://dev.azure.com>.
2. Create a Personal Access Token: scope **Marketplace → Manage**, organization **All accessible organizations**. PATs expire, so note the date.
3. Create a publisher at <https://marketplace.visualstudio.com/manage>. Its ID must equal `publisher` in `package.json` (`scual`) and cannot be changed later.
4. Log in once: `pnpm exec vsce login scual` and paste the PAT.

### Open VSX

1. Sign in at <https://open-vsx.org> with GitHub and sign the Publisher Agreement.
2. Create an access token under your profile settings.
3. Claim the namespace once: `npx ovsx create-namespace scual -p <token>`.

## Before the first release

- Remove `"private": true` from `package.json`; `vsce` refuses to publish private packages.
- Set a real `version`. Versions are immutable on both registries, so every fix needs a new one.
- Add a `LICENSE` file and a `license` field, then drop `--skip-license` from the `package` script.
- Set `repository`, `icon` (128×128 PNG), `categories` and `keywords`. Drop `--allow-missing-repository` once `repository` is set so README images resolve.
- Document the `ti` CLI requirement in the README; the extension does nothing without it.

## Release

```sh
pnpm typecheck && pnpm test
pnpm package                                  # builds ticgit-ui.vsix

pnpm exec vsce publish --packagePath ticgit-ui.vsix   # VS Code Marketplace
npx ovsx publish ticgit-ui.vsix -p <open-vsx-token>   # Open VSX
git tag v<version> && git push --tags
```

Both registries scan uploads, so the listing can take a few minutes to appear. Users get updates automatically.

## Pre-releases

`vsce publish --pre-release` (and `ovsx publish --pre-release`) publish to the pre-release channel. By convention use an odd minor version for pre-releases and an even one for stable, since the same version cannot exist in both channels.

## Manual upload

If the CLI fails, upload `ticgit-ui.vsix` by hand: the Marketplace management page has "New extension → Visual Studio Code", and open-vsx.org has a publish page.

## Checklist

- [ ] Tests and typecheck pass
- [ ] `version` bumped, `CHANGELOG.md` updated
- [ ] `ticgit-ui.vsix` rebuilt from a clean tree
- [ ] Published to the Marketplace
- [ ] Published to Open VSX
- [ ] Tag pushed
