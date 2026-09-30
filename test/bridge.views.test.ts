import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok } from "./support/fakeCommandRunner";
import type { Invocation, Reply } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");

type Harness = ReturnType<typeof createHarness>;
const tiArgs = (h: Harness) => h.runner.all.filter((i) => i.exe === DEFAULT_TI).map((i) => i.args);
const gitCalls = (h: Harness) => h.runner.all.filter((i) => i.exe === "git" && i.args[1] === "user.email");

/** ti answering `list` from the fixture and `views` from `views`; git config from `email`. */
function script(opts: { views?: Reply; email?: Reply | ((inv: Invocation) => Reply) } = {}) {
  return (inv: Invocation): Reply => {
    if (inv.exe === "git") {
      const e = opts.email ?? ok("me@example.com\n");
      return typeof e === "function" ? e(inv) : e;
    }
    if (inv.args[0] === "list" && inv.args.includes("--json")) return ok(listJson);
    if (inv.args[0] === "views" && inv.args.length === 1) return opts.views ?? ok("(no saved views)\nRun `ti list` with filters, then `ti views save <name>` to save.\n");
    return ok("");
  };
}

const view = (name: string, f: Partial<Record<"status" | "state" | "tag" | "assigned" | "order" | "search", string>> = {}) => ({
  name,
  status: "",
  state: "",
  tag: "",
  assigned: "",
  order: "",
  search: "",
  ...f,
});

describe("saved views listing through the webview bridge", () => {
  it("loads them with plain `ti views` after the tickets", async () => {
    const h = createHarness({ root: "/work/repo", script: script() });

    await h.send({ command: "refresh" });

    expect(tiArgs(h)).toEqual([["list", "--all", "--subissues", "--json"], ["views"]]);
    expect(h.runner.all.every((i) => i.cwd === "/work/repo")).toBe(true);
  });

  it("posts no views for the empty listing", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "refresh" });

    expect(h.lastState().savedViews).toEqual([]);
    expect(h.lastState().tickets).toHaveLength(2);
  });

  it("posts no views for blank output", async () => {
    const h = createHarness({ script: script({ views: ok("  \n\n") }) });

    await h.send({ command: "refresh" });

    expect(h.lastState().savedViews).toEqual([]);
  });

  it("parses one view per line with its long flags", async () => {
    const h = createHarness({
      script: script({
        views: ok("  open-features --status open --tag feature --order priority\n  mine --assigned me@example.com --order created.desc\n"),
      }),
    });

    await h.send({ command: "refresh" });

    expect(h.lastState().savedViews).toEqual([
      view("open-features", { status: "open", tag: "feature", order: "priority" }),
      view("mine", { assigned: "me@example.com", order: "created.desc" }),
    ]);
  });

  it("understands short flags, where -s is the state and not the status", async () => {
    const h = createHarness({ script: script({ views: ok("quick -s in-progress -g ui -a bob -o title.asc\n") }) });

    await h.send({ command: "refresh" });

    expect(h.lastState().savedViews).toEqual([view("quick", { state: "in-progress", tag: "ui", assigned: "bob", order: "title.asc" })]);
  });

  it("keeps a multi-word name and captures the search flag", async () => {
    const h = createHarness({ script: script({ views: ok("  my open work --status open --search parser\n") }) });

    await h.send({ command: "refresh" });

    expect(h.lastState().savedViews).toEqual([view("my open work", { status: "open", search: "parser" })]);
  });

  it("lets the first occurrence of a repeated flag win", async () => {
    const h = createHarness({ script: script({ views: ok("dup --tag a --tag b\n") }) });

    await h.send({ command: "refresh" });

    expect(h.lastState().savedViews).toEqual([view("dup", { tag: "a" })]);
  });

  it("keeps a view saved without filters, next to a filtered one", async () => {
    const h = createHarness({ script: script({ views: ok("  all (no filters)\n  open-bugs --status open --tag bug --order priority.desc\n") }) });

    await h.send({ command: "refresh" });

    expect(h.lastState().savedViews).toEqual([view("all"), view("open-bugs", { status: "open", tag: "bug", order: "priority.desc" })]);
  });

  it("still shows the tickets, with no views, when `ti views` fails", async () => {
    const h = createHarness({ script: script({ views: fail("boom") }) });

    await h.send({ command: "refresh" });

    expect(h.lastState().error).toBe("");
    expect(h.lastState().tickets).toHaveLength(2);
    expect(h.lastState().savedViews).toEqual([]);
    expect(h.notifications()).toEqual([]);
  });

  it("runs nothing while the workspace is untrusted", async () => {
    const h = createHarness({ trusted: false, script: script() });

    await h.send({ command: "refresh" });

    expect(h.runner.all).toEqual([]);
  });
});

describe("current user (the Me filter) through the webview bridge", () => {
  it("posts `git config user.email` of the active Root", async () => {
    const h = createHarness({ root: "/work/repo", script: script({ email: ok("  me@example.com\n") }) });

    await h.send({ command: "refresh" });

    expect(gitCalls(h)).toEqual([{ exe: "git", args: ["config", "user.email"], cwd: "/work/repo" }]);
    expect(h.lastState().currentUser).toBe("me@example.com");
  });

  it("probes once per Root, not on every refresh", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "refresh" });
    await h.send({ command: "refresh" });
    await h.send({ command: "setState", id: "abc", value: "review" });

    expect(gitCalls(h)).toHaveLength(1);
    expect(h.lastState().currentUser).toBe("me@example.com");
  });

  it("probes again for another Root and posts that Root's user", async () => {
    const h = createHarness({
      roots: ["/a", "/b"],
      script: script({ email: (inv) => ok(inv.cwd === "/a" ? "a@example.com\n" : "b@example.com\n") }),
    });

    await h.send({ command: "refresh" });
    expect(h.lastState().currentUser).toBe("a@example.com");
    await h.send({ command: "setRoot", root: "/b" });

    expect(h.lastState().currentUser).toBe("b@example.com");
    await h.send({ command: "setRoot", root: "/a" });
    expect(h.lastState().currentUser).toBe("a@example.com");
    expect(gitCalls(h).map((i) => i.cwd)).toEqual(["/a", "/b"]);
  });

  it.each([
    ["is unset (exit 1)", fail("", 1)],
    ["prints nothing", ok("\n")],
    ["cannot run", Object.assign(new Error("spawn git ENOENT"), { code: "ENOENT" })],
  ])("posts an empty user when git config %s", async (_name, email) => {
    const h = createHarness({ script: script({ email }) });

    await h.send({ command: "refresh" });

    expect(h.lastState().currentUser).toBe("");
    expect(h.lastState().tickets).toHaveLength(2);
    expect(h.lastState().error).toBe("");
  });
});

describe("saveView through the webview bridge", () => {
  it("primes `ti list` with the filters, saves the view, then reloads", async () => {
    const h = createHarness({ root: "/work/repo", script: script() });

    await h.send({ command: "saveView", name: "  open bugs ", status: "open", tag: "bug", assigned: "me@example.com", order: "priority.desc" });

    expect(tiArgs(h)).toEqual([
      ["list", "--status", "open", "--tag", "bug", "--assigned", "me@example.com", "--order", "priority.desc"],
      ["views", "save", "--", "open bugs"],
      ["list", "--all", "--subissues", "--json"],
      ["views"],
    ]);
    expect(h.runner.all.filter((i) => i.exe === DEFAULT_TI).every((i) => i.cwd === "/work/repo")).toBe(true);
    expect(h.notifications()).toEqual([
      { level: "info", message: "TicGit: View saved. Saved the current filters as a view.", buttons: [] },
    ]);
  });

  it("passes only the filters that are present", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "saveView", name: "recent", order: "created.desc", tag: "", assigned: "" });
    await h.send({ command: "saveView", name: "everything" });

    const lists = tiArgs(h).filter((a) => a[0] === "list" && !a.includes("--json"));
    expect(lists).toEqual([["list", "--order", "created.desc"], ["list"]]);
  });

  it("shows the new view after the reload", async () => {
    let saved = false;
    const h = createHarness({
      script: (inv) => {
        if (inv.args[0] === "views" && inv.args[1] === "save") saved = true;
        if (inv.args[0] === "views" && inv.args.length === 1) return ok(saved ? "  mine --assigned me@example.com\n" : "(no saved views)\n");
        return script()(inv);
      },
    });
    await h.send({ command: "refresh" });
    expect(h.lastState().savedViews).toEqual([]);

    await h.send({ command: "saveView", name: "mine", assigned: "me@example.com" });

    expect(h.lastState().savedViews).toEqual([view("mine", { assigned: "me@example.com" })]);
  });

  it("ignores a blank or missing name without running ti", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "saveView", name: "   ", status: "open" });
    await h.send({ command: "saveView", status: "open" });
    await h.send({ command: "saveView", name: 7 });

    expect(h.runner.all).toEqual([]);
  });

  it("reports a failed save natively, skips the save step, and reloads", async () => {
    const h = createHarness({
      script: (inv) => (inv.args[0] === "list" && !inv.args.includes("--json") ? fail("fatal: something unexpected") : script()(inv)),
    });

    await h.send({ command: "saveView", name: "x", status: "open" });

    expect(tiArgs(h).map((a) => a.slice(0, 2))).toEqual([["list", "--status"], ["list", "--all"], ["views"]]);
    expect(h.notifications()).toEqual([
      { level: "error", message: "TicGit: Command didn't complete. fatal: something unexpected", buttons: ["Open Output"] },
    ]);
  });

  it("spawns nothing while the workspace is untrusted", async () => {
    const h = createHarness({ trusted: false, script: script() });

    await h.send({ command: "saveView", name: "x" });

    expect(h.runner.all).toEqual([]);
  });
});

describe("deleteView through the webview bridge", () => {
  it("deletes the named view, confirms, then reloads", async () => {
    const h = createHarness({ root: "/work/repo", script: script() });

    await h.send({ command: "deleteView", value: " open bugs " });

    expect(tiArgs(h)).toEqual([
      ["views", "delete", "--", "open bugs"],
      ["list", "--all", "--subissues", "--json"],
      ["views"],
    ]);
    expect(h.notifications()).toEqual([
      { level: "info", message: "TicGit: View deleted. Removed the saved view.", buttons: [] },
    ]);
  });

  it("ignores a blank or missing name without running ti", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "deleteView", value: "  " });
    await h.send({ command: "deleteView" });

    expect(h.runner.all).toEqual([]);
  });

  it("reports a failed delete natively and still reloads", async () => {
    const h = createHarness({ script: (inv) => (inv.args[1] === "delete" ? fail("no such view") : script()(inv)) });

    await h.send({ command: "deleteView", value: "ghost" });

    expect(h.notifications()).toEqual([
      { level: "error", message: "TicGit: Command didn't complete. no such view", buttons: ["Open Output"] },
    ]);
    expect(tiArgs(h).map((a) => a[0])).toEqual(["views", "list", "views"]);
  });

  it("spawns nothing while the workspace is untrusted", async () => {
    const h = createHarness({ trusted: false, script: script() });

    await h.send({ command: "deleteView", value: "x" });

    expect(h.runner.all).toEqual([]);
  });
});
