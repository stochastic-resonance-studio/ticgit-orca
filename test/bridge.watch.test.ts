import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok, type Invocation } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const listArgs = ["list", "--all", "--subissues", "--json"];
const revParse = { exe: "git", args: ["rev-parse", "--git-dir", "--git-common-dir"] };

/** `git rev-parse --git-dir --git-common-dir` prints the two paths, one per line. */
const plainRepo = ".git\n.git\n";

const scriptWith =
  (gitDirs: (inv: Invocation) => string | Error = () => plainRepo) =>
  (inv: Invocation) => {
    if (inv.exe === "git" && inv.args[0] === "rev-parse") {
      const out = gitDirs(inv);
      return out instanceof Error ? fail(out.message, 128) : ok(out);
    }
    return ok(inv.args[0] === "list" ? listJson : "");
  };

const lists = (h: ReturnType<typeof createHarness>) =>
  h.runner.invocations.filter((i) => i.args[0] === "list").length;

describe("live refresh watcher (ticket e05235)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  describe("arming", () => {
    it("does not arm before the active Root is resolved, then arms once the first load resolves it", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith() });

      await h.idle();
      expect(h.watchers.created()).toEqual([]);
      expect(h.runner.all.filter((i) => i.exe === "git")).toEqual([]);

      await h.send({ command: "ready" });

      expect(h.watchers.active()).toEqual(["/work/repo/.git"]);
    });

    it("stays unarmed while there is no Root, and arms when a repository opens", async () => {
      const h = createHarness({ root: null, script: scriptWith() });
      await h.send({ command: "ready" });
      expect(h.watchers.created()).toEqual([]);

      h.git.openRepository("/work/late");
      await h.idle();

      expect(h.watchers.active()).toEqual(["/work/late/.git"]);
    });

    it("asks git for the git dir in the Root", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith() });

      await h.send({ command: "ready" });

      expect(h.runner.all.filter((i) => i.exe === "git" && i.args[0] === "rev-parse")).toEqual([
        { ...revParse, cwd: "/work/repo" },
      ]);
    });

    it("does not arm in an untrusted workspace, and arms when trust is granted", async () => {
      const h = createHarness({ root: "/work/repo", trusted: false, script: scriptWith() });
      await h.send({ command: "ready" });
      expect(h.watchers.created()).toEqual([]);
      expect(h.runner.all.filter((i) => i.exe === "git")).toEqual([]);

      h.trust.grant();
      await h.idle();

      expect(h.watchers.active()).toEqual(["/work/repo/.git"]);
    });

    it("watches the git dir of a linked worktree's shared common dir, so refs/meta is seen", async () => {
      const h = createHarness({
        root: "/work/wt",
        script: scriptWith(() => "/work/main/.git/worktrees/wt\n/work/main/.git\n"),
      });

      await h.send({ command: "ready" });

      expect(h.watchers.active()).toEqual(["/work/main/.git"]);
    });

    it("resolves a relative git dir (a submodule) against the Root", async () => {
      const h = createHarness({
        root: "/work/super/sub",
        script: scriptWith(() => "../.git/modules/sub\n../.git/modules/sub\n"),
      });

      await h.send({ command: "ready" });

      expect(h.watchers.active()).toEqual(["/work/super/.git/modules/sub"]);
    });

    it("arms nothing, quietly, when git cannot locate the git dir", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith(() => new Error("fatal: not a git repository")) });

      await h.send({ command: "ready" });

      expect(h.watchers.created()).toEqual([]);
      expect(h.notifications()).toEqual([]);
      expect(h.lastState().tickets).toHaveLength(2);
    });

    // Evidence (real ti 0.3.1 in a temp repo, `find .git -newer` around each command): `ti new`, `comment`,
    // `state` and `tag` change only `git-meta.sqlite` in the git dir; `ti push`/`sync` change `refs/meta/local/main`
    // and `refs/meta/remotes/main` (plus `git-meta.sqlite`, FETCH_HEAD and packs); an ordinary `git commit`
    // touches COMMIT_EDITMSG, logs/, objects/ and refs/heads/, never those. So the pattern must include the
    // sqlite file and refs/meta (and packed-refs, where a gc puts refs), and must not be a bare `*`.
    it("watches only what ticket data changes, not every top-level git file", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith() });

      await h.send({ command: "ready" });

      expect(h.watchers.patterns()).toEqual(["{git-meta.sqlite,refs/meta/**,packed-refs}"]);
    });

    it("uses the same narrow pattern for a worktree's common dir and a submodule's git dir", async () => {
      const h = createHarness({
        roots: ["/work/wt", "/work/super/sub"],
        script: scriptWith((inv) =>
          inv.cwd === "/work/wt" ? "/work/main/.git/worktrees/wt\n/work/main/.git\n" : "../.git/modules/sub\n../.git/modules/sub\n",
        ),
      });

      await h.send({ command: "ready" });

      expect(h.watchers.created()).toEqual(["/work/main/.git", "/work/super/.git/modules/sub"]);
      expect(new Set(h.watchers.patterns())).toEqual(new Set(["{git-meta.sqlite,refs/meta/**,packed-refs}"]));
    });

    it("keeps one watcher per Root however often it reloads", async () => {
      const h = createHarness({ roots: ["/work/a", "/work/b"], script: scriptWith() });

      await h.send({ command: "ready" });
      await h.send({ command: "refresh" });
      await h.send({ command: "setRoot", root: "/work/b" });

      expect(h.watchers.created()).toEqual(["/work/a/.git", "/work/b/.git"]);
    });
  });

  describe("debounce", () => {
    it("turns a burst of file events into one refresh", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith() });
      await h.send({ command: "ready" });
      expect(lists(h)).toBe(1);

      for (let i = 0; i < 5; i++) {
        h.watchers.fire("/work/repo/.git");
        await vi.advanceTimersByTimeAsync(100);
      }
      expect(lists(h)).toBe(1); // still inside the quiet window of the last event

      await vi.advanceTimersByTimeAsync(300);
      await h.idle();

      expect(lists(h)).toBe(2);
      expect(h.runner.invocations.at(-1)).toEqual({ exe: DEFAULT_TI, args: listArgs, cwd: "/work/repo" });
    });

    it("waits 400 ms after the last event", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith() });
      await h.send({ command: "ready" });

      h.watchers.fire("/work/repo/.git");
      await vi.advanceTimersByTimeAsync(399);
      expect(lists(h)).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      await h.idle();

      expect(lists(h)).toBe(2);
    });

    it("posts the refreshed state to the page", async () => {
      let list = listJson;
      const h = createHarness({ root: "/work/repo", script: (inv) => (inv.args[0] === "list" ? ok(list) : scriptWith()(inv)) });
      await h.send({ command: "ready" });
      h.posted.length = 0;

      list = JSON.stringify(JSON.parse(listJson).slice(0, 1));
      h.watchers.fire("/work/repo/.git");
      await vi.advanceTimersByTimeAsync(400);
      await h.idle();

      // One post: starting the load changes nothing the page shows (ticket ceb11b).
      expect(h.stateMessages().map((s) => [s.loading, s.tickets.length])).toEqual([[false, 1]]);
    });

    it("refreshes once per burst when bursts are far apart", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith() });
      await h.send({ command: "ready" });

      h.watchers.fire("/work/repo/.git");
      h.watchers.fire("/work/repo/.git");
      await vi.advanceTimersByTimeAsync(400);
      await h.idle();
      h.watchers.fire("/work/repo/.git");
      await vi.advanceTimersByTimeAsync(400);
      await h.idle();

      expect(lists(h)).toBe(3);
    });

    it("ignores events from a Root that is not the active one", async () => {
      const h = createHarness({ roots: ["/work/a", "/work/b"], script: scriptWith() });
      await h.send({ command: "ready" });

      h.watchers.fire("/work/b/.git");
      await vi.advanceTimersByTimeAsync(400);
      await h.idle();

      expect(lists(h)).toBe(1);
    });

    it("follows the active Root after a switch", async () => {
      const h = createHarness({ roots: ["/work/a", "/work/b"], script: scriptWith() });
      await h.send({ command: "ready" });
      await h.send({ command: "setRoot", root: "/work/b" });

      h.watchers.fire("/work/b/.git");
      await vi.advanceTimersByTimeAsync(400);
      await h.idle();

      expect(h.runner.invocations.at(-1)).toEqual({ exe: DEFAULT_TI, args: listArgs, cwd: "/work/b" });
    });
  });

  describe("disposal", () => {
    it("disposes the watcher of a Root that goes away, and only that one", async () => {
      const h = createHarness({ roots: ["/work/a", "/work/b"], script: scriptWith() });
      await h.send({ command: "ready" });

      h.git.closeRepository("/work/b");
      await h.idle();

      expect(h.watchers.active()).toEqual(["/work/a/.git"]);
    });

    it("arms a Root that opens later, alongside the existing ones", async () => {
      const h = createHarness({ root: "/work/a", script: scriptWith() });
      await h.send({ command: "ready" });

      h.git.openRepository("/work/b");
      await h.idle();

      expect(h.watchers.active()).toEqual(["/work/a/.git", "/work/b/.git"]);
    });

    it("disposes every watcher when Git is disabled", async () => {
      const h = createHarness({ root: "/work/a", script: scriptWith() });
      await h.send({ command: "ready" });

      h.git.setEnabled(false);
      await h.idle();

      expect(h.watchers.active()).toEqual([]);
    });

    it("drops a refresh still waiting out its debounce when the Root goes away", async () => {
      const h = createHarness({ roots: ["/work/a", "/work/b"], script: scriptWith() });
      await h.send({ command: "ready" });
      h.watchers.fire("/work/a/.git");

      h.git.closeRepository("/work/a");
      await h.idle();
      await vi.advanceTimersByTimeAsync(400);
      await h.idle();

      // The view moved to /work/b by itself (one load); the stale event caused no further one.
      expect(h.runner.invocations.filter((i) => i.args[0] === "list").map((i) => i.cwd)).toEqual(["/work/a", "/work/b"]);
    });

    it("disposes watchers and pending refreshes when the extension shuts down", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith() });
      await h.send({ command: "ready" });
      h.watchers.fire("/work/repo/.git");

      h.dispose();
      await vi.advanceTimersByTimeAsync(400);
      await h.idle();

      expect(h.watchers.active()).toEqual([]);
      expect(lists(h)).toBe(1);
    });

    it("does not leave a watcher behind when the Root vanishes while git is still answering", async () => {
      const h = createHarness({ root: "/work/a", script: scriptWith() });
      h.send({ command: "ready" });
      h.git.closeRepository("/work/a");
      await h.idle();

      expect(h.watchers.active()).toEqual([]);
    });
  });

  describe("Watch git-meta setting (ticgit.watchGitMeta)", () => {
    it("defaults to on", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith() });

      await h.send({ command: "ready" });

      expect(h.watchers.active()).toHaveLength(1);
    });

    it("never arms while off", async () => {
      const h = createHarness({ root: "/work/repo", settings: { watchGitMeta: false }, script: scriptWith() });

      await h.send({ command: "ready" });

      expect(h.watchers.created()).toEqual([]);
      expect(h.runner.all.filter((i) => i.exe === "git" && i.args[0] === "rev-parse")).toEqual([]);
    });

    it("stops the watchers, and any pending refresh, as soon as it is turned off", async () => {
      const h = createHarness({ roots: ["/work/a", "/work/b"], script: scriptWith() });
      await h.send({ command: "ready" });
      h.watchers.fire("/work/a/.git");

      h.changeSettings({ watchGitMeta: false });
      await h.idle();
      await vi.advanceTimersByTimeAsync(400);
      await h.idle();

      expect(h.watchers.active()).toEqual([]);
      expect(lists(h)).toBe(1);
    });

    it("arms again, live, when turned back on", async () => {
      const h = createHarness({ root: "/work/repo", settings: { watchGitMeta: false }, script: scriptWith() });
      await h.send({ command: "ready" });

      h.changeSettings({ watchGitMeta: true });
      await h.idle();

      expect(h.watchers.active()).toEqual(["/work/repo/.git"]);
    });

    it("does not arm on a change while the active Root is still unresolved", async () => {
      const h = createHarness({ root: "/work/repo", settings: { watchGitMeta: false }, script: scriptWith() });

      h.changeSettings({ watchGitMeta: true });
      await h.idle();

      expect(h.watchers.created()).toEqual([]);
    });

    it("treats a non-boolean value as the default (on)", async () => {
      const h = createHarness({ root: "/work/repo", settings: { watchGitMeta: "nope" }, script: scriptWith() });

      await h.send({ command: "ready" });

      expect(h.watchers.active()).toHaveLength(1);
    });

    it("does not disturb existing watchers when an unrelated setting changes", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith() });
      await h.send({ command: "ready" });

      h.changeSettings({ blockedDragPolicy: "BLOCK" });
      await h.idle();

      expect(h.watchers.created()).toEqual(["/work/repo/.git"]);
      expect(h.watchers.active()).toEqual(["/work/repo/.git"]);
    });
  });

  describe("focus fallback", () => {
    it("refreshes when the page reports it regained focus", async () => {
      const h = createHarness({ root: "/work/repo", settings: { watchGitMeta: false }, script: scriptWith() });
      await h.send({ command: "ready" });

      await h.send({ command: "focus" });

      expect(lists(h)).toBe(2);
    });

    it("refreshes when the view becomes visible", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith(() => new Error("fatal")) });
      await h.send({ command: "ready" });

      await h.setVisible(true);

      expect(lists(h)).toBe(2);
      expect(h.lastState().tickets).toHaveLength(2);
    });

    it("does not refresh when the view is hidden", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith() });
      await h.send({ command: "ready" });

      await h.setVisible(false);

      expect(lists(h)).toBe(1);
    });

    it("does nothing after the page is gone", async () => {
      const h = createHarness({ root: "/work/repo", script: scriptWith() });
      await h.send({ command: "ready" });

      h.detach();
      await h.setVisible(true);

      expect(lists(h)).toBe(1);
    });
  });
});
