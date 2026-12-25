import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CommandResult, CommandRunner } from "./commandRunner";
import { checkAllowed, type Managed } from "./managedMarker";
import { TicgitException } from "./ticgitException";
import { parseSavedViews, type SavedView } from "./savedViews";
import { parseHistory, parseStats, parseSyncResult, parseTicketJson, parseTicketList, parseTicketsJson, parseUsers, type HistoryEntry, type Stats, type SyncResult, type Ticket } from "./types";


/** The `ti list` dimensions a saved view can round-trip; blank means unset. */
export interface ViewFilters {
  status?: string;
  tag?: string;
  assigned?: string;
  order?: string;
}

/** A Ticket to create; blank `assigned`, `parent` and `dependsOn` mean none. */
export interface NewTicket {
  title: string;
  description: string;
  tags: string[];
  assigned: string;
  parent: string;
  /** Id of a Ticket the new one depends on (`--depends-on`, ticket `4f1eae`); a client parameter only, no form field. */
  dependsOn?: string;
}

/**
 * Typed wrapper over the `ti` CLI. All process access goes through the
 * injected runner; `binary` resolves the executable lazily so a settings
 * change is picked up without rebuilding the client; `root` is the git
 * working directory `ti` runs in; `managed` is its marker, which every `ti` call is checked against.
 */
export class TicgitClient {
  constructor(
    private readonly runner: CommandRunner,
    private readonly binary: () => string,
    readonly root: string,
    private readonly managed: Managed | null = null,
  ) {}

  async list(): Promise<Ticket[]> {
    // `ti list` hides sub-issues by default; the webview needs them to nest the tree.
    const res = await this.exec(["list", "--all", "--subissues", "--json"]);
    return parseTicketList(res.stdout);
  }

  /** Initialize TicGit metadata on the repo (ticket `692da4`); `ti init` on an already Initialized Root exits 0. */
  async init(): Promise<void> {
    await this.exec(["init"]);
  }

  /**
   * Pick the best next open ticket to work on and check it out (`ti next`),
   * returning the picked ticket, or null when none is eligible (`{"next":null}`).
   */
  async next(tag?: string, assigned?: string): Promise<Ticket | null> {
    const args = [
      "next",
      ...(tag ? ["--tag", tag] : []),
      ...(assigned ? ["--assigned", assigned] : []),
      "--json",
    ];
    const res = await this.exec(args);
    const parsed = JSON.parse(res.stdout);
    if (parsed && typeof parsed === "object" && "next" in parsed && (parsed as any).next === null) {
      return null;
    }
    return parseTicketJson(res.stdout);
  }

  /** Saved filter views; `ti views` has no JSON mode, so its text listing is parsed. */
  async views(): Promise<SavedView[]> {
    const res = await this.exec(["views"]);
    return parseSavedViews(res.stdout);
  }

  /** Ticket change history log (ticket `6c4b6d`). */
  async history(id: string): Promise<HistoryEntry[]> {
    const res = await this.exec(["history", "--ticket", id, "--json"]);
    return parseHistory(res.stdout);
  }

  /** Repository ticket statistics dashboard (ticket `d449a1`). */
  async stats(): Promise<Stats> {
    const res = await this.exec(["stats", "--json"]);
    return parseStats(res.stdout);
  }

  /** Users mailmap (ticket `b77885`). */
  async users(): Promise<Record<string, string[]>> {
    const res = await this.exec(["users", "--json"]);
    return parseUsers(res.stdout);
  }

  /** Add a user mapping to the mailmap (ticket `b77885`). */
  async usersAdd(nick: string, email: string): Promise<void> {
    await this.exec(["users", "add", nick, email]);
  }

  /** Remove a user mapping from the mailmap (ticket `b77885`). */
  async usersRemove(nick: string, email?: string): Promise<void> {
    const args = ["users", "rm", nick];
    if (email) args.push(email);
    await this.exec(args);
  }

  /** List writeups (ticket `b4c4f4`). */
  async writeupList(all = false): Promise<string> {
    const res = await this.exec(["writeup", "list", ...(all ? ["--all"] : [])]);
    return res.stdout;
  }

  /** Show one writeup (ticket `b4c4f4`). */
  async writeupShow(id: string, all = false): Promise<string> {
    const res = await this.exec(["writeup", "show", id, ...(all ? ["--all"] : [])]);
    return res.stdout;
  }

  /** Create a new writeup (ticket `b4c4f4`). */
  async writeupNew(title: string, body?: string, tags: string[] = []): Promise<void> {
    const nonBlankBody = body && body.trim() !== "";
    const tagArgs = tags.length ? ["--tags", tags.join(",")] : [];
    if (nonBlankBody) {
      await this.withTempFile(body, (file) =>
        this.exec(["writeup", "new", "--title", title, "--file", file, ...tagArgs]),
      );
    } else {
      await this.exec(["writeup", "new", "--title", title, ...tagArgs]);
    }
  }

  /** Append a new version to a writeup (ticket `b4c4f4`). */
  async writeupEdit(id: string, body: string): Promise<void> {
    await this.withTempFile(body, (file) => this.exec(["writeup", "edit", id, "--file", file]));
  }

  /** Promote a writeup to a Ticket (ticket `b4c4f4`). */
  async writeupPromote(id: string): Promise<void> {
    await this.exec(["writeup", "promote", id]);
  }

  /** Close a writeup (ticket `b4c4f4`). */
  async writeupClose(id: string): Promise<void> {
    await this.exec(["writeup", "close", id]);
  }

  /** Link a writeup to a Ticket (ticket `b4c4f4`). */
  async writeupLink(writeup: string, ticket: string): Promise<void> {
    await this.exec(["writeup", "link", writeup, ticket]);
  }

  /** Unlink a writeup from a Ticket (ticket `b4c4f4`). */
  async writeupUnlink(writeup: string, ticket: string): Promise<void> {
    await this.exec(["writeup", "unlink", writeup, ticket]);
  }

  /** List reviews in JSON format (ticket `7d6ec6`). */
  async reviewList(all = false, status?: string): Promise<string> {
    const res = await this.exec([
      "review",
      "list",
      ...(all ? ["--all"] : []),
      ...(status ? ["--status", status] : []),
      "--json",
    ]);
    return res.stdout;
  }

  /** Show a review in JSON format (ticket `7d6ec6`). */
  async reviewShow(review?: string): Promise<string> {
    const res = await this.exec(["review", "show", ...(review ? [review] : []), "--json"]);
    return res.stdout;
  }

  /** Create a new review for the current branch (ticket `7d6ec6`). */
  async reviewNew(o: { ticket?: string; title?: string; reviewers?: string[] }): Promise<void> {
    await this.exec([
      "review",
      "new",
      ...(o.ticket ? ["--ticket", o.ticket] : []),
      ...(o.title ? ["--title", o.title] : []),
      ...(o.reviewers ?? []).flatMap((r) => ["--reviewer", r]),
    ]);
  }

  /** Add a reviewer to a review (ticket `7d6ec6`). */
  async reviewAddReviewer(review: string, email: string): Promise<void> {
    await this.exec(["review", "add-reviewer", review, email]);
  }

  /** Add a comment to a review (ticket `7d6ec6`). */
  async reviewComment(review: string, body: string): Promise<void> {
    await this.exec(["review", "comment", review, body]);
  }

  /** Approve a review (ticket `7d6ec6`). */
  async reviewApprove(review: string): Promise<void> {
    await this.exec(["review", "approve", review]);
  }

  /** Request changes on a review (ticket `7d6ec6`). */
  async reviewRequestChanges(review: string, body: string): Promise<void> {
    await this.exec(["review", "request-changes", review, body]);
  }

  /** Update review metadata or integration sha (ticket `7d6ec6`). */
  async reviewUpdate(review?: string): Promise<void> {
    await this.exec(["review", "update", ...(review ? [review] : [])]);
  }

  /**
   * The Root's `git config user.email` (the Me filter), or "" when unset or
   * unavailable. Never throws.
   */
  async userEmail(): Promise<string> {
    try {
      const res = await this.runner.run("git", ["config", "user.email"], this.root);
      return res.exitCode === 0 ? res.stdout.trim() : "";
    } catch {
      return "";
    }
  }

  /**
   * Whether a git-meta remote is configured: some `remote.<name>.meta` git config
   * entry is `true` (what `ti init` sets, and what `ti` itself checks). Never
   * throws; a failed probe is "not configured".
   */
  async metaRemoteConfigured(): Promise<boolean> {
    try {
      const res = await this.runner.run("git", ["config", "--get-regexp", "remote\\..*\\.meta"], this.root);
      return res.exitCode === 0 && res.stdout.split("\n").some((line) => /^remote\..+\.meta\s+true$/i.test(line.trim()));
    } catch {
      return false;
    }
  }

  /** Whether the GitHub `gh` CLI runs (`gh --version` exits 0). Never throws. */
  async ghAvailable(): Promise<boolean> {
    try {
      return (await this.runner.run("gh", ["--version"], this.root)).exitCode === 0;
    } catch {
      return false;
    }
  }

  async show(id: string): Promise<Ticket> {
    const res = await this.exec(["show", id, "--json"]);
    return parseTicketJson(res.stdout);
  }

  async setState(id: string, state: string): Promise<void> {
    await this.exec(["state", state, "--ticket", id]);
  }

  /** Resolve/close a ticket. `ti close` takes the id positionally (not `--ticket`). */
  async close(id: string): Promise<void> {
    await this.exec(["close", id]);
  }

  /**
   * Permanently deletes Tickets, with their whole sub-issue subtree when `recursive`, and returns
   * the ones `ti` reports removed (ticket `4f1eae`).
   */
  async deleteTickets(ids: string[], recursive = true): Promise<Ticket[]> {
    const res = await this.exec(["delete", "-y", ...(recursive ? ["-r"] : []), "--json", ...ids]);
    return parseTicketsJson(res.stdout);
  }

  /** Assigns `email`, or clears the assignee when it is null. */
  async assign(id: string, email: string | null): Promise<void> {
    await this.exec(setOrClear("assign", email, id));
  }

  async setPoints(id: string, points: string): Promise<void> {
    await this.exec(["points", points, "--ticket", id]);
  }

  async comment(id: string, text: string): Promise<void> {
    // `--` so a comment starting with "-" is a body, not an option.
    await this.exec(["comment", "--ticket", id, "--", text]);
  }

  async checkout(id: string): Promise<void> {
    await this.exec(["checkout", id]);
  }

  async setPriority(id: string, priority: string): Promise<void> {
    await this.exec(setOrClear("priority", priority.trim() === "" ? null : priority, id));
  }

  async setMilestone(id: string, milestone: string): Promise<void> {
    await this.exec(["milestone", milestone, "--ticket", id]);
  }

  /** Makes `id` a sub-issue of `parent`, or un-parents it when `parent` is null. */
  async setParent(id: string, parent: string | null): Promise<void> {
    await this.exec(setOrClear("subissue", parent, id));
  }

  /** `id` depends on `dep` (the blocker). */
  async addDependency(id: string, dep: string): Promise<void> {
    await this.exec(["depends", dep, "--ticket", id]);
  }

  async removeDependency(id: string, dep: string): Promise<void> {
    await this.exec(["depends", dep, "--remove", "--ticket", id]);
  }

  /**
   * Adds and/or removes tags. `ti tag` refuses tags to add and `--remove` in one call (checked
   * against ti 0.3.1; its options are only `--remove` and the tags), so a change doing both cannot
   * be one atomic call and runs two: adds first, then the removal (comma-separated, as `--remove`
   * takes one value). Adds go first so a failure between the two leaves a superset of the intended
   * tags rather than losing one. If the removal fails after the additions were applied, the error
   * says the update was partial; the caller reloads, so the UI shows the true tags.
   */
  async tag(id: string, add: string[], remove: string[]): Promise<void> {
    if (add.length) await this.exec(["tag", "--ticket", id, ...add]);
    if (!remove.length) return;
    try {
      await this.exec(["tag", "--ticket", id, "--remove", remove.join(",")]);
    } catch (e) {
      if (add.length && e instanceof TicgitException) {
        throw new TicgitException(
          e.result,
          `Tags were only partly updated: added ${add.join(", ")}, but removing ${remove.join(", ")} failed. ${e.message}`,
          e.args,
        );
      }
      throw e;
    }
  }

  /**
   * Saves a named view. `ti views save` records the filters of the last
   * `ti list`, so first run a `ti list` carrying exactly these filters (no
   * `--all`/`--json`, which would add dimensions to the view), then save.
   */
  async saveView(name: string, f: ViewFilters): Promise<void> {
    await this.exec([
      "list",
      ...(f.status ? ["--status", f.status] : []),
      ...(f.tag ? ["--tag", f.tag] : []),
      ...(f.assigned ? ["--assigned", f.assigned] : []),
      ...(f.order ? ["--order", f.order] : []),
    ]);
    // `--` so a name starting with "-" is a name, not an option.
    await this.exec(["views", "save", "--", name]);
  }

  async deleteView(name: string): Promise<void> {
    await this.exec(["views", "delete", "--", name]);
  }

  /**
   * Pulls then pushes ticket metadata through the meta remote. Resolves what it did (ticket `0352e0`),
   * or null when `ti` printed something unreadable: the sync itself succeeded either way.
   */
  async sync(): Promise<SyncResult | null> {
    return parseSyncResult((await this.exec(["sync", "--json"])).stdout);
  }

  /** Pushes ticket metadata without pulling; the result has empty `pulled` and `updated` (ticket `0352e0`). */
  async push(): Promise<SyncResult | null> {
    return parseSyncResult((await this.exec(["push", "--json"])).stdout);
  }

  /** Imports the GitHub issues of the Root's repository as Tickets, through `gh` (ticket `e1d31f`). */
  async importGh(repo?: string): Promise<void> {
    const trimmed = repo?.trim();
    await this.exec(trimmed ? ["import", "gh", "--repo", trimmed] : ["import", "gh"]);
  }

  /** Imports issues from Linear (`ti import linear`, ticket `e1d31f`). */
  async importLinear(team?: string, limit?: number): Promise<void> {
    const trimmedTeam = team?.trim();
    await this.exec([
      "import",
      "linear",
      ...(trimmedTeam ? ["--team", trimmedTeam] : []),
      ...(limit !== undefined ? ["--limit", String(limit)] : []),
    ]);
  }

  /** Creates a Ticket; title and description go through a temp file (title, blank line, description). */
  async newTicket(o: NewTicket): Promise<void> {
    await this.withBodyFile(o.title, o.description, (file) =>
      this.exec([
        "new",
        "--file",
        file,
        ...(o.tags.length ? ["--tags", o.tags.join(",")] : []),
        ...(o.assigned ? ["--assigned", o.assigned] : []),
        ...(o.parent ? ["--subissue", o.parent] : []),
        ...(o.dependsOn ? ["--depends-on", o.dependsOn] : []),
      ]),
    );
  }

  /** Set or clear the code link URI on a ticket (`ti code`, ticket `89bcec`). */
  async setCode(id: string, uri: string): Promise<void> {
    const trimmed = uri.trim();
    await this.exec(trimmed === "" ? ["code", "--clear", "--ticket", id] : ["code", trimmed, "--ticket", id]);
  }

  /** Set custom metadata field on a ticket via a temp file (`ti meta`, ticket `89bcec`). */
  async setMeta(id: string, field: string, value: string): Promise<void> {
    await this.withTempFile(value, (file) => this.exec(["meta", field, "--ticket", id, "--file", file]));
  }

  /** Rewrites a Ticket's title and description together, through a temp file. */
  async edit(id: string, title: string, description: string): Promise<void> {
    await this.withBodyFile(title, description, (file) => this.exec(["edit", id, "--file", file]));
  }

  /** Writes `content` to a private temp file for the duration of `use`. */
  private async withTempFile<T>(content: string, use: (file: string) => Promise<T>): Promise<T> {
    const dir = await mkdtemp(join(tmpdir(), "ticgit-"));
    try {
      const file = join(dir, "body.md");
      await writeFile(file, content, "utf8");
      return await use(file);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** Writes `title\n\ndescription` to a private temp file for the duration of `use`. */
  private async withBodyFile<T>(title: string, description: string, use: (file: string) => Promise<T>): Promise<T> {
    return this.withTempFile(`${title}\n\n${description}`, use);
  }

  /** Run `ti <args>` in the root; throw TicgitException on nonzero exit, ManagedRefusal before running a call the Root's manager does not allow. */
  private async exec(args: string[]): Promise<CommandResult> {
    checkAllowed(this.managed, args);
    const res = await this.runner.run(this.binary(), args, this.root);
    if (res.exitCode !== 0) {
      const msg = res.stderr.trim() || res.stdout.trim() || `ti ${args.join(" ")} failed (exit ${res.exitCode})`;
      throw new TicgitException(res, msg, args);
    }
    return res;
  }
}

/** `ti <command> <value> --ticket <id>`, or `ti <command> --clear --ticket <id>` when `value` is null. */
function setOrClear(command: string, value: string | null, id: string): string[] {
  return value === null ? [command, "--clear", "--ticket", id] : [command, value, "--ticket", id];
}
