# Issue tracker: ticgit

Issues for this repo live as Git-native tickets managed by the `ti` CLI. Tickets are stored as Git metadata (not `.scratch/` markdown, not GitHub/GitLab Issues) and travel with the repo via `ti sync`.

## Conventions

- **Create a ticket**: `ti new --title "..." [--tags ...] [--comment "..."]`. Don't create GitHub/GitLab issues or `.scratch/` markdown files.
- **Read tickets**: `ti list --markdown`, `ti show <id> --markdown`, or `ti list --json` / `ti show <id> --json` for programmatic parsing. Prefer `--markdown` when reading for context, `--json` when parsing fields.
- **Claim/work on a ticket**: `ti checkout <id>` to select a current ticket, `ti comment "..."` for progress notes.
- **Change lifecycle**: `ti state <status[:state]> [-t <id>]` (e.g. `ti state blocked`, `ti state closed:wontfix`). `ti close [<id>]` is shorthand for marking resolved — it takes the ticket positionally, not via `-t`.
- **Labels**: `ti tag <tags...> [-t <id>]` / `ti tag -d <tags...> [-t <id>]` to remove. See `triage-labels.md` for the role-to-tag mapping.
- **Assign**: `ti assign <user> [-t <id>]`.
- **Sync**: `ti sync` (pulls then pushes ticket metadata via Git). Ticket history moves with normal Git operations since it's stored in Git metadata, not a separate server.
- **No PR surface**: ticgit has no concept of pull requests as a triage input. Skills that pull external PRs into triage (GitHub/GitLab mode) don't apply here.

## Sequence & Ordering Conventions

- **Human Indexing**: Ticket titles should include a sequential zero-padded prefix when part of an ordered plan (e.g., `ti new --title "[01] Core parser"`).
- **Dependency Graphs**: Always link sequential steps with `ti depends <previous-id> -t <next-id>`.
- **Map Ledger**: When creating sub-issues for a `wayfinder-map`, record their sequential order in the map ticket's body under an `## Execution Plan` section with both order index and short hash.

## Spec implementation tickets

A **spec** ticket (tagged `spec`, `ready-for-agent`) decomposes into implementation tickets that are **sub-issues** of the spec ticket — this is the default, so a spec does not restate it.

- **Create each step as a sub-issue**: `ti new --title "[01] <step>" --subissue <spec-id> --tags ready-for-agent`.
- **Ordering**: the `[NN]` zero-padded prefix is the order index within the spec, per Human Indexing above.
- **Dependencies**: link sequential steps with `ti depends <previous-id> -t <next-id>`.
- **Citation**: code cites the short id, never the `[NN]` prefix.

## Citing a ticket or a spec from code

A comment that cites a ticket or a spec has to resolve for a reader who only has the repo and `ti`:

- **Ticket**: the six-character short id in backticks — `` ticket `af6796` `` — resolvable with `ti show af6796`. Never the plan's order index (`[07]`), which is ambiguous across plans (two different tickets have been "[07]"), and never a seven-character prefix (`1acda09`), which `ti` doesn't accept.
- **Spec**: `SPEC-<n>` plus the narrowest locator its body offers, plus the short id on first use in the file — ``SPEC-1 §3 (ticket `7f1fb5`)``. Specs live as tickets, so a bare "the spec" points at nothing. The locator is `§<n>` for SPEC-1, whose description carries numbered `## <n>.` headings, and `story <k>` for the numbered list under a spec's _User Stories_ — ``SPEC-3 story 9 (ticket `1acda0`)``.
- **Test names**: the same labels, but bare and without the short id — `it("matches the SPEC-1 §7 visual target …")`, `describe("respawn path (ticket 6e6ca9: …)")`. A test name is printed, not rendered, so backticks are noise there; `ti list --all` resolves a `SPEC-<n>` label on its own.
- **User-facing strings** (panel labels, thrown messages, the guide) cite nothing: their reader has neither the repo nor `ti`. Put the citation in the comment above instead.
- **Decision**: `ADR-<nnnn>` — the number resolves on its own against `docs/adr/`, so the path (`docs/adr/0002-widened-control-ranges.md`) is for comments that lean on the ADR's detail rather than just naming it.
- When a deviation from a spec ships, the spec ticket carries the note (body edit plus a comment), so the spec never reads as unimplemented — see PLAN-1 (`c04915`) and SPEC-2 (`f1092d`) for the shape.
- If there's nothing that resolves, cite nothing and state the reason in prose.

## When a skill says "publish to the issue tracker"

Run `ti new` with the appropriate title, tags, and comment.

## When a skill says "fetch the relevant ticket"

Run `ti show <id> --markdown` (or `--json` if the skill is parsing fields). The user will normally pass the ticket id or a unique prefix directly.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a ticket; its tickets are **sub-issues** of the map.

- **Map**: `ti new --title "<effort name>" --tags wayfinder-map`, body holds the Destination / Execution Plan / Notes / Decisions-so-far / Not yet specified / Out of scope sections (edit via `ti edit <id>`).
- **Child ticket**: `ti new --title "<number> <question>" --subissue <map-id> --tags wayfinder-<type>` where `<type>` is `research`/`prototype`/`grilling`/`task`.
- **Blocking**: `ti depends <blocker-id> -t <ticket-id>` (native dependency — shows in `ti show`/`ti tui`). A ticket is unblocked when every dependency is closed.
- **Frontier**: `ti list --tag wayfinder-<map-id-or-tag> --json`, filtered to open, unassigned tickets whose `depends_on` are all closed. `ti next` also skips tickets with unresolved dependencies and can suggest the next one directly.
- **Claim**: `ti assign <own-email> -t <ticket-id>` before any work — an assigned open ticket, or subticket, is claimed.
- **Resolve**: `ti comment -t <ticket-id> "<answer>"` (or `ti edit` to fold the answer into the description), then `ti close <ticket-id>` (or `ti state resolved -t <ticket-id>`), then append a context pointer (gist + `ti show <id>` reference) to the map ticket's Decisions-so-far via `ti edit <map-id>`.
