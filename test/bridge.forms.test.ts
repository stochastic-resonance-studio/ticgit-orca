import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok } from "./support/fakeCommandRunner";
import type { Invocation, Reply } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const showJson = readFileSync(new URL("./fixtures/show.json", import.meta.url), "utf8");
const ID = "a1b2c3d4-0000-4000-8000-000000000001";
const READS = ["list", "show"];

type Harness = ReturnType<typeof createHarness>;
const writes = (h: Harness) => h.runner.invocations.filter((i) => !READS.includes(i.args[0]!));
const argvs = (h: Harness) => h.runner.invocations.map((i) => i.args);

/** What a `--file` argument pointed at while `ti` was running: the temp file is gone afterwards. */
interface Captured {
  path: string;
  content: string;
}

/** ti answering reads from fixtures; writes go to `write`, with any `--file` temp file read on the spot. */
function tiScript(files: Captured[] = [], write: (inv: Invocation) => Reply = () => ok("")) {
  return (inv: Invocation) => {
    if (inv.args[0] === "show") return ok(showJson);
    if (inv.args[0] === "list") return ok(listJson);
    const at = inv.args.indexOf("--file");
    if (at >= 0) files.push({ path: inv.args[at + 1]!, content: readFileSync(inv.args[at + 1]!, "utf8") });
    return write(inv);
  };
}

describe("create form through the webview bridge", () => {
  it("creates with the title and description in a temp file, then reloads the list", async () => {
    const files: Captured[] = [];
    const h = createHarness({ root: "/work/repo", script: tiScript(files) });

    await h.send({ command: "create", title: "Fix the thing", description: "It is broken.\nBadly." });

    const [create] = writes(h);
    expect(create).toMatchObject({ exe: DEFAULT_TI, cwd: "/work/repo" });
    expect(create!.args).toEqual(["new", "--file", files[0]!.path]);
    expect(files[0]!.content).toBe("Fix the thing\n\nIt is broken.\nBadly.");
    expect(argvs(h).map((a) => a[0])).toEqual(["new", "list"]);
    expect(h.lastState().tickets.length).toBeGreaterThan(0);
    expect(h.notifications()).toEqual([]);
  });

  it("passes tags, assignee and parent as flags", async () => {
    const files: Captured[] = [];
    const h = createHarness({ script: tiScript(files) });

    await h.send({ command: "create", title: "T", description: "D", tags: "bug, ui ,,", assigned: "me@example.com", parent: "abc123" });

    expect(writes(h)[0]!.args).toEqual([
      "new", "--file", files[0]!.path, "--tags", "bug,ui", "--assigned", "me@example.com", "--subissue", "abc123",
    ]);
  });

  it("creates with just a title, leaving the description empty", async () => {
    const files: Captured[] = [];
    const h = createHarness({ script: tiScript(files) });

    await h.send({ command: "create", title: "  Only a title  ", description: "" });

    expect(writes(h)[0]!.args).toEqual(["new", "--file", files[0]!.path]);
    expect(files[0]!.content).toBe("Only a title\n\n");
  });

  it("rejects an empty title without running ti", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "create", title: "   ", description: "body" });
    await h.send({ command: "create", description: "body" });
    await h.send({ command: "create", title: 7 });

    expect(h.runner.invocations).toEqual([]);
    expect(h.notifications()).toEqual([]);
  });

  it("removes the temp file after ti succeeds and after it fails", async () => {
    const files: Captured[] = [];
    const h = createHarness({ script: tiScript(files, () => fail("nope")) });
    await h.send({ command: "create", title: "T", description: "D" });
    const okFiles: Captured[] = [];
    const h2 = createHarness({ script: tiScript(okFiles) });
    await h2.send({ command: "create", title: "T", description: "D" });

    expect(existsSync(files[0]!.path)).toBe(false);
    expect(existsSync(okFiles[0]!.path)).toBe(false);
  });

  it("reports a failed create natively and still reloads", async () => {
    const h = createHarness({ script: tiScript([], () => fail("fatal: something unexpected")) });

    await h.send({ command: "create", title: "T" });

    expect(h.notifications()).toEqual([
      { level: "error", message: "TicGit: Command didn't complete. fatal: something unexpected", buttons: ["Open Output"] },
    ]);
    expect(argvs(h).map((a) => a[0])).toEqual(["new", "list"]);
  });

  it("spawns nothing while the workspace is untrusted", async () => {
    const h = createHarness({ trusted: false, script: tiScript() });

    await h.send({ command: "create", title: "T" });

    expect(h.runner.invocations).toEqual([]);
  });
});

describe("batched edit through the webview bridge", () => {
  it("applies every field in the fixed order", async () => {
    const files: Captured[] = [];
    const h = createHarness({ root: "/work/repo", script: tiScript(files) });

    await h.send({
      command: "editBatch",
      id: ID,
      // Deliberately not in the fixed order.
      tagsRemove: "old",
      tagsAdd: "bug,ui",
      milestone: "m1",
      priority: "2",
      points: "3",
      assigned: "a@b.co",
      state: "review",
      description: "D",
      title: "T",
    });

    expect(writes(h).map((i) => i.args)).toEqual([
      ["edit", ID, "--file", files[0]!.path],
      ["state", "review", "--ticket", ID],
      ["assign", "a@b.co", "--ticket", ID],
      ["points", "3", "--ticket", ID],
      ["priority", "2", "--ticket", ID],
      ["milestone", "m1", "--ticket", ID],
      ["tag", "--ticket", ID, "bug", "ui"],
      ["tag", "--ticket", ID, "--remove", "old"],
    ]);
    expect(writes(h).every((i) => i.cwd === "/work/repo")).toBe(true);
    expect(files[0]!.content).toBe("T\n\nD");
    expect(argvs(h).at(-1)).toEqual(["list", "--all", "--subissues", "--json"]);
    expect(h.notifications()).toEqual([]);
  });

  it.each([
    [{ state: "in-progress" }, [["state", "in-progress", "--ticket", ID]]],
    [{ priority: "2" }, [["priority", "2", "--ticket", ID]]],
    [{ priority: "" }, [["priority", "--clear", "--ticket", ID]]],
    [{ assigned: "" }, [["assign", "--clear", "--ticket", ID]]],
    [{ tagsAdd: "a, b" }, [["tag", "--ticket", ID, "a", "b"]]],
    [{ tagsRemove: "x" }, [["tag", "--ticket", ID, "--remove", "x"]]],
    [{ milestone: "v2" }, [["milestone", "v2", "--ticket", ID]]],
  ])("skips absent keys: %j", async (changes, argv) => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "editBatch", id: ID, ...changes });

    expect(writes(h).map((i) => i.args)).toEqual(argv);
  });

  it("sends one edit for a title and description change, and writes both to the file", async () => {
    const files: Captured[] = [];
    const h = createHarness({ script: tiScript(files) });

    await h.send({ command: "editBatch", id: ID, title: "New title", description: "" });

    expect(writes(h).map((i) => i.args)).toEqual([["edit", ID, "--file", files[0]!.path]]);
    expect(files[0]!.content).toBe("New title\n\n");
    expect(existsSync(files[0]!.path)).toBe(false);
  });

  it("makes no ti call, not even a reload, when no field changed", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "editBatch", id: ID });
    await h.send({ command: "editBatch", id: ID, tagsAdd: " , ", tagsRemove: "" });

    expect(h.runner.invocations).toEqual([]);
  });

  it("rejects an empty title, applying nothing", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "editBatch", id: ID, title: "  ", description: "D", state: "review" });
    await h.send({ command: "editBatch", id: ID, description: "D" });

    expect(h.runner.invocations).toEqual([]);
  });

  it("ignores an edit with no ticket id", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "editBatch", state: "review" });
    await h.send({ command: "editBatch", id: 7, state: "review" });

    expect(h.runner.invocations).toEqual([]);
  });

  it("stops at the first failing field, reports it, and reloads to show what was applied", async () => {
    const h = createHarness({
      script: tiScript([], (inv) => (inv.args[0] === "state" ? fail("Error: invalid ticket state `bogus` (expected one of: new)") : ok(""))),
    });
    await h.send({ command: "show", id: ID });

    await h.send({ command: "editBatch", id: ID, title: "T", description: "D", state: "bogus", points: "3" });

    expect(argvs(h).map((a) => a[0])).toEqual(["show", "edit", "state", "list", "show"]);
    expect(h.notifications()).toHaveLength(1);
    expect(h.notifications()[0]).toMatchObject({ level: "warning", buttons: ["Open Output"] });
    expect(h.notifications()[0]!.message).toContain("TicGit: Not a valid state.");
    expect(h.lastState().loading).toBe(false);
  });

  describe("tag changes (real `ti tag` cannot add and remove in one call)", () => {
    const tagsOnly = { command: "editBatch", id: ID, tagsAdd: "bug,ui", tagsRemove: "old,stale" };

    it("says so when the removal fails after the additions were applied, and refreshes to the true state", async () => {
      const h = createHarness({
        script: tiScript([], (inv) => (inv.args.includes("--remove") ? fail("Error: boom") : ok(""))),
      });
      await h.send({ command: "show", id: ID });

      await h.send(tagsOnly);

      expect(argvs(h).map((a) => a.join(" "))).toEqual([
        `show ${ID} --json`,
        `tag --ticket ${ID} bug ui`,
        `tag --ticket ${ID} --remove old,stale`,
        "list --all --subissues --json",
        `show ${ID} --json`,
      ]);
      expect(h.notifications()).toHaveLength(1);
      expect(h.notifications()[0]).toMatchObject({ level: "error", buttons: ["Open Output"] });
      const message = h.notifications()[0]!.message;
      expect(message).toMatch(/partly updated/i);
      expect(message).toContain("bug, ui");
      expect(message).toContain("old, stale");
      expect(h.lastState()).toMatchObject({ loading: false });
      expect(h.lastState().tickets).toHaveLength(2);
      expect(h.output()).toContain("boom");
    });

    it("runs no removal, and reports no partial update, when the additions fail", async () => {
      const h = createHarness({
        script: tiScript([], (inv) => (inv.args[0] === "tag" ? fail("Error: boom") : ok(""))),
      });

      await h.send(tagsOnly);

      expect(writes(h).map((i) => i.args)).toEqual([["tag", "--ticket", ID, "bug", "ui"]]);
      expect(argvs(h).at(-1)).toEqual(["list", "--all", "--subissues", "--json"]);
      expect(h.notifications()).toHaveLength(1);
      expect(h.notifications()[0]!.message).not.toMatch(/partly/i);
    });

    it("does not call a removal-only failure partial", async () => {
      const h = createHarness({ script: tiScript([], () => fail("Error: boom")) });

      await h.send({ command: "editBatch", id: ID, tagsRemove: "old" });

      expect(h.notifications()[0]!.message).not.toMatch(/partly/i);
    });
  });

  it("refreshes the open drawer after the edit", async () => {
    const h = createHarness({ script: tiScript() });
    await h.send({ command: "show", id: ID });

    await h.send({ command: "editBatch", id: ID, state: "review" });

    expect(h.posted.filter((m) => m.command === "detail")).toHaveLength(2);
  });

  it("spawns nothing while the workspace is untrusted", async () => {
    const h = createHarness({ trusted: false, script: tiScript() });

    await h.send({ command: "editBatch", id: ID, state: "review" });

    expect(h.runner.invocations).toEqual([]);
  });
});
