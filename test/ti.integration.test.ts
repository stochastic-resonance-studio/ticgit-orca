import { existsSync, statSync } from "node:fs";
import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RealCommandRunner } from "../src/cli/commandRunner";
import { isInitialized } from "../src/cli/initialized";
import { MARKER_FILE, readMarker } from "../src/cli/managedMarker";
import { createRealRunnerHarness } from "./support/harness";

/**
 * Second check at the bridge seam (SPEC-1's Testing Decisions, ticket `6a9245`; ticket `7340ec`):
 * the same webview messages as the fake-runner suites, but through the real CommandRunner into a real
 * `ti` in a throwaway git repository. It exists to catch what the scripted fake cannot, namely the real
 * argv and JSON shapes disagreeing with the fake-based assumptions.
 *
 * Isolation: a fresh `git init` under the OS temp dir with a local identity, and HOME, the global git
 * config and XDG_CONFIG_HOME pointed at temp too, so nothing reads or writes the user's own repo or
 * config. There is no remote, and no `sync`, `push` or `importGh` message is ever sent.
 *
 * Skipped when `ti` (or `git`) is not on PATH.
 */

const exe = (name: string): string | null => {
  const dirs = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  // `~/.cargo/bin` is where `cargo install` puts `ti`; the extension falls back to it as well.
  for (const dir of [...dirs, join(homedir(), ".cargo/bin")]) {
    const file = join(dir, name);
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
};
const ti = exe("ti");
const git = exe("git");

const EMAIL = "it-user@example.com";
const ENV_KEYS = ["HOME", "XDG_CONFIG_HOME", "GIT_CONFIG_GLOBAL", "GIT_CONFIG_NOSYSTEM", "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"];

describe.skipIf(ti === null || git === null)("bridge over a real ti in a temp git repository", () => {
  const runner = new RealCommandRunner();
  const saved: Record<string, string | undefined> = {};
  let sandbox = "";
  let repo = "";
  let h: ReturnType<typeof createRealRunnerHarness>;

  const state = () => h.lastState();
  const byTitle = (title: string) => {
    const t = state().tickets.find((x: any) => x.title === title);
    if (!t) throw new Error(`no ticket "${title}" in ${JSON.stringify(state().tickets.map((x: any) => x.title))}`);
    return t;
  };
  const lastDetail = () => h.posted.filter((m) => m.command === "detail").at(-1)?.ticket;
  const sh = async (cmd: string, args: string[]) => {
    const res = await runner.run(cmd, args, repo);
    if (res.exitCode !== 0) throw new Error(`${cmd} ${args.join(" ")}: ${res.stderr || res.stdout}`);
  };

  beforeAll(async () => {
    sandbox = await realpath(await mkdtemp(join(tmpdir(), "ticgit-it-")));
    for (const k of ENV_KEYS) saved[k] = process.env[k];
    for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete process.env[k];
    process.env.HOME = join(sandbox, "home");
    process.env.XDG_CONFIG_HOME = join(sandbox, "xdg");
    process.env.GIT_CONFIG_GLOBAL = join(sandbox, "home", ".gitconfig");
    process.env.GIT_CONFIG_NOSYSTEM = "1";
    repo = join(sandbox, "repo");
    await mkdir(process.env.HOME, { recursive: true });
    await mkdir(repo);
    await sh("git", ["init", "-q"]);
    await sh("git", ["config", "user.email", EMAIL]);
    await sh("git", ["config", "user.name", "Integration Test"]);
    await sh(ti!, ["init"]);
    h = createRealRunnerHarness({ root: repo, binaryPath: ti!, executables: [ti!], pathDirs: [dirname(ti!)], home: process.env.HOME, confirmAnswer: true }, runner);
  });

  afterAll(async () => {
    h?.dispose();
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    if (sandbox) await rm(sandbox, { recursive: true, force: true });
  });

  // The steps below share one repository and run in order, like the user's session they mimic.

  it("boots on an empty repository with the local identity as the current user", async () => {
    await h.send({ command: "ready" });

    expect(state()).toMatchObject({
      tickets: [],
      currentUser: EMAIL,
      activeRoot: repo,
      error: "",
      loading: false,
      binaryMissing: false,
      metaRemoteConfigured: false,
      openCount: 0,
    });
  });

  it("creates tickets and lists them with their fields", async () => {
    await h.send({ command: "create", title: "Fix the parser", description: "It drops\nthe last line.", tags: "bug, ui", assigned: "dev@example.com" });
    await h.send({ command: "create", title: "Write docs", description: "", tags: "", assigned: "", parent: "" });

    expect(state().tickets).toHaveLength(2);
    expect(state().openCount).toBe(2);
    const fix = byTitle("Fix the parser");
    expect(fix).toMatchObject({
      description: "It drops\nthe last line.",
      state: "new",
      status: "open",
      assigned: "dev@example.com",
      points: "",
      priority: "",
      milestone: "",
      parent: "",
      children: [],
      dependsOn: [],
      blocks: [],
      comments: [],
    });
    expect(fix.id).toMatch(/^[0-9a-f-]{36}$/);
    expect([...fix.tags].sort()).toEqual(["bug", "ui"]);
    expect(byTitle("Write docs")).toMatchObject({ description: "", assigned: "", tags: [], state: "new" });
    expect(h.notifications()).toEqual([]);
  });

  it("changes a state and posts the reloaded list", async () => {
    await h.send({ command: "setState", id: byTitle("Fix the parser").id, value: "in-progress" });

    expect(byTitle("Fix the parser")).toMatchObject({ state: "in-progress", status: "open" });
    expect(state().openCount).toBe(2);
  });

  it("adds a comment (even one starting with a dash) and shows it in the detail drawer", async () => {
    const id = byTitle("Fix the parser").id;

    await h.send({ command: "comment", id, value: "-1 on the old approach\nsecond line" });
    await h.send({ command: "show", id });

    expect(lastDetail()).toMatchObject({ id, title: "Fix the parser", state: "in-progress" });
    expect(lastDetail().comments).toEqual([{ author: EMAIL, text: "-1 on the old approach\nsecond line" }]);
    expect(byTitle("Fix the parser").comments).toHaveLength(1);
  });

  it("applies a batched edit of every field, and the open drawer follows it", async () => {
    const id = byTitle("Fix the parser").id;

    await h.send({
      command: "editBatch",
      id,
      title: "Fix the lexer",
      description: "Rewritten.",
      state: "review",
      assigned: "",
      points: "5",
      priority: "2",
      milestone: "v1",
      tagsAdd: "extra",
      tagsRemove: "ui",
    });

    expect(h.notifications()).toEqual([]);
    const edited = byTitle("Fix the lexer");
    expect(edited).toMatchObject({ id, description: "Rewritten.", state: "review", status: "open", assigned: "", points: "5", priority: "2", milestone: "v1" });
    expect([...edited.tags].sort()).toEqual(["bug", "extra"]);
    expect(edited.comments).toHaveLength(1);
    expect(lastDetail()).toMatchObject({ id, title: "Fix the lexer", points: "5", milestone: "v1", state: "review" });
  });

  it("links a sub-issue and a dependency, then removes the dependency", async () => {
    const parent = byTitle("Fix the lexer").id;
    const child = byTitle("Write docs").id;

    await h.send({ command: "setParent", id: child, value: parent });
    await h.send({ command: "addDep", id: child, value: parent });

    expect(byTitle("Write docs")).toMatchObject({ parent, dependsOn: [parent] });
    expect(byTitle("Fix the lexer")).toMatchObject({ children: [child], blocks: [child] });

    await h.send({ command: "removeDep", id: child, value: parent });

    expect(byTitle("Write docs")).toMatchObject({ parent, dependsOn: [] });
    expect(byTitle("Fix the lexer").blocks).toEqual([]);
    expect(h.notifications()).toEqual([]);
  });

  it("closes a ticket through its state: Status follows, and the open count drops", async () => {
    await h.send({ command: "setState", id: byTitle("Write docs").id, value: "wontfix" });

    expect(byTitle("Write docs")).toMatchObject({ state: "wontfix", status: "closed" });
    expect(state().openCount).toBe(1);
  });

  it("maps a real ti rejection to friendly text and leaves the ticket alone", async () => {
    await h.send({ command: "setState", id: byTitle("Fix the lexer").id, value: "bogus" });

    expect(h.notifications()).toHaveLength(1);
    expect(h.notifications()[0]).toMatchObject({ level: "warning", message: expect.stringContaining("Not a valid state") });
    expect(byTitle("Fix the lexer").state).toBe("review");
    expect(state().error).toBe("");
  });

  it("posts a ticket's history, newest first, in the shape the drawer reads", async () => {
    await h.send({ command: "history", id: byTitle("Fix the lexer").id });

    const msg = h.posted.filter((m) => m.command === "history").at(-1);
    expect(msg.error).toBe("");
    expect(msg.entries.length).toBeGreaterThan(0);
    for (const e of msg.entries) {
      expect(e).toEqual({
        field: expect.any(String),
        value: expect.any(String),
        operation: expect.any(String),
        email: EMAIL,
        at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      });
    }
    const times = msg.entries.map((e: any) => Date.parse(e.at));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it("posts the stats counters and breakdown maps", async () => {
    await h.send({ command: "stats" });

    const msg = h.posted.filter((m) => m.command === "stats").at(-1);
    expect(msg.error).toBe("");
    expect(msg.stats.total).toBe(state().tickets.length);
    expect(msg.stats).toMatchObject({
      open: expect.any(Number),
      closed: expect.any(Number),
      created7d: expect.any(Number),
      closed7d: expect.any(Number),
      withComments: expect.any(Number),
      states: expect.any(Object),
      tags: expect.any(Object),
      assignees: expect.any(Object),
    });
  });

  it("adds and removes a users mailmap entry", async () => {
    await h.send({ command: "usersAdd", nick: "itnick", email: "it-nick@example.com" });
    expect(h.posted.filter((m) => m.command === "users").at(-1)).toMatchObject({ error: "", users: { itnick: ["it-nick@example.com"] } });

    await h.send({ command: "usersRemove", nick: "itnick", email: null });
    const after = h.posted.filter((m) => m.command === "users").at(-1);
    expect(after.error).toBe("");
    expect(after.users.itnick).toBeUndefined();
  });

  it("leaves a Ticket's State alone on a Managed Root, and still takes the comment its marker allows (ticket 665659)", async () => {
    const m = createRealRunnerHarness(
      { root: repo, binaryPath: ti!, executables: [ti!], pathDirs: [dirname(ti!)], home: process.env.HOME, confirmAnswer: true, marker: readMarker },
      runner,
    );
    await m.start();
    const { id, state: before } = m.lastState().tickets[0];
    const now = () => m.lastState().tickets.find((t: any) => t.id === id);
    const marker = join(repo, MARKER_FILE);
    await writeFile(marker, JSON.stringify({ managed: { by: "planner", message: "Use planner.", allow: ["comment"] } }));
    try {
      const target = before === "blocked" ? "review" : "blocked";
      await m.send({ command: "setState", id, value: target });
      await m.send({ command: "deleteTicket", id });
      await m.send({ command: "comment", id, value: "allowed here" });

      expect(now().state).toBe(before);
      expect(now().comments.map((c: any) => c.text)).toContain("allowed here");
      expect(m.notifications().map((n) => n.message)).toEqual(["TicGit: Use planner.", "TicGit: Use planner."]);
      expect(m.confirmations()).toEqual([]);
    } finally {
      await rm(marker);
      m.dispose();
    }
  });

  it("sees the initialized repository as Initialized, and a fresh one as not", async () => {
    expect(await isInitialized(repo)).toBe(true);

    const fresh = join(sandbox, "fresh");
    await mkdir(fresh);
    await sh("git", ["init", "-q", fresh]);
    expect(await isInitialized(fresh)).toBe(false);
  });

  it("picks the next ticket when eligible, and returns null with info notification when none are eligible", async () => {
    const fixId = byTitle("Fix the lexer").id;
    await h.send({ command: "next" });

    const goto = h.posted.filter((m) => m.command === "goto");
    expect(goto).toEqual([{ command: "goto", id: fixId }]);

    // Close the last open ticket so no eligible tickets remain
    await h.send({ command: "close", id: fixId });
    expect(state().openCount).toBe(0);

    const notificationsCountBefore = h.notifications().length;
    await h.send({ command: "next" });

    // No new goto message was posted
    expect(h.posted.filter((m) => m.command === "goto")).toHaveLength(1);

    const newNotifications = h.notifications().slice(notificationsCountBefore);
    expect(newNotifications).toEqual([
      { level: "info", message: "TicGit: No ticket to work on next.", buttons: [] },
    ]);
  });

  // ticket `4f1eae`: the last test of the suite, as it leaves the parent Ticket with one sub-issue
  it("deletes a Ticket together with its whole sub-issue subtree", async () => {
    const parent = byTitle("Fix the lexer").id;
    expect(state().tickets).toHaveLength(2);

    await h.send({ command: "deleteTicket", id: parent });

    expect(h.confirmations().at(-1)!.message).toContain("Delete “Fix the lexer” and all of its sub-issues?");
    expect(state().tickets).toEqual([]);
    expect(h.notifications().filter((n) => n.level === "error")).toEqual([]);
  });
});
