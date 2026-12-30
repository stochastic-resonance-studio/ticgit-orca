# Open the Panel at a Ticket

Another plugin or a script can have the Panel open with a given Ticket as its Selection. It leaves a request file in the repository, then opens the Panel.

## How to ask

1. Write the request to `<git common dir>/ticgit-ui/open.json`. Create the `ticgit-ui` folder if it is missing.

   ```json
   { "ticket": "f61bb13d-ad6b-40e2-ad4d-b9aa8acda05d", "at": "2026-12-30T14:00:00Z" }
   ```

2. Focus the Orca workspace that has the Ticket.
3. Run `orca plugin open stochastic-resonance-studio.ticgit-ui --panel ticgit`.

Steps 1 and 2 can come in either order, and the Panel may already be open.

`git rev-parse --path-format=absolute --git-common-dir`, run in the workspace, prints the git common dir. All worktrees of a repository share it.

| Field | Value |
| --- | --- |
| `ticket` | The full Ticket id, or a prefix of at least 6 characters that only one Ticket has. |
| `at` | The time of the request, in ISO 8601 with `Z` or an offset such as `+02:00`. |

To keep the Panel from reading half a file, write to another name in the same folder and rename it to `open.json`.

## What happens

- The Panel selects the Ticket in the view it is showing, list or board. The plugin then deletes the file, so a request applies once.
- A request counts for less than 60 seconds from `at`. A time 60 seconds or more in the future does not count either.
- A request that is old, malformed, or names no Ticket or several changes nothing. Its file stays, and the next request overwrites it.
- A request never changes a Ticket and never moves the focus to another workspace. If another repository has the focus, the request waits until its own gets it, or until it is too old.
- The "Watch git-meta" setting does not matter.

There is no error message. A file that is still there after a few seconds means that the Panel has not selected the Ticket.

## Why a file

- `orca plugin open` takes a plugin and a panel, and has no way to pass a Ticket.
- A file needs no new plugin capability, so users have nothing new to approve.
- The file can be written before the Panel, or the plugin itself, is running.
- The git common dir belongs to the repository, so the file never shows in `git status` and is the same from every worktree.

The plugin cannot see whether the Panel is open, so it deletes the file only after the page has confirmed the selection. A request written while the Panel is closed is still there when it opens.
