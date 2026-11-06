import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness } from "./support/harness";
import { fail, ok } from "./support/fakeCommandRunner";
import type { Invocation, Reply } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const LIST = ["list", "--all", "--subissues", "--json"];

function script(write: (inv: Invocation) => Reply = () => ok("")) {
  return (inv: Invocation): Reply => {
    if (inv.exe === "gh") return ok("gh version 2.50.0\n");
    if (inv.exe === "git") return inv.args[1] === "--get-regexp" ? ok("remote.origin.meta true\n") : ok("me@example.com\n");
    if (inv.args[0] === "list" && inv.args.includes("--json")) return ok(listJson);
    if (inv.args[0] === "views" && inv.args.length === 1) return ok("");
    return write(inv);
  };
}
const argvs = (h: ReturnType<typeof createHarness>) => h.runner.invocations.map((i) => i.args);

describe("Command Palette commands with the sidebar never opened", () => {
  it("Refresh reloads the list in the Root", async () => {
    const h = createHarness({ hidden: true, root: "/work/repo", script: script() });

    await h.command("refresh");

    expect(argvs(h)).toEqual([LIST]);
    expect(h.runner.invocations[0]!.cwd).toBe("/work/repo");
  });

  it.each([
    ["sync", [["sync", "--json"], LIST]],
    ["push", [["push", "--json"], LIST]],
    ["importGh", [["import", "gh"], LIST]],
  ] as const)("%s runs the same ti command as the page's message, then reloads", async (command, expected) => {
    const viaCommand = createHarness({ hidden: true, script: script() });
    const viaPage = createHarness({ script: script() });

    await viaCommand.command(command);
    await viaPage.send({ command });

    expect(argvs(viaCommand)).toEqual(expected);
    expect(viaCommand.notifications()).toEqual(viaPage.notifications());
    expect(viaCommand.notifications()).toHaveLength(1);
  });

  it("reports a failure natively, exactly as from the page", async () => {
    const h = createHarness({ hidden: true, script: script(() => fail("Error: git-meta error: no metadata remotes configured")) });

    await h.command("sync");

    expect(h.notifications().map((n) => [n.level, n.buttons])).toEqual([["warning", ["Open Output"]]]);
  });

  it("spawns nothing while untrusted", async () => {
    const h = createHarness({ hidden: true, trusted: false, script: script() });

    for (const c of ["refresh", "sync", "push", "importGh"] as const) await h.command(c);

    expect(h.runner.all).toEqual([]);
  });
});

describe("New Ticket command", () => {
  it("asks an open page to show its create form", async () => {
    const h = createHarness({ script: script() });

    await h.command("newTicket");

    expect(h.posted.filter((m) => m.command === "newTicket")).toHaveLength(1);
    expect(h.runner.all).toEqual([]);
  });

  it("holds the request until the sidebar is first opened and its page is ready", async () => {
    const h = createHarness({ hidden: true, script: script() });

    await h.command("newTicket");
    h.showView();
    expect(h.posted.filter((m) => m.command === "newTicket")).toEqual([]);
    await h.send({ command: "ready" });

    expect(h.posted.filter((m) => m.command === "newTicket")).toHaveLength(1);
    // delivered after the initial state, and only once
    await h.send({ command: "ready" });
    expect(h.posted.filter((m) => m.command === "newTicket")).toHaveLength(1);
  });
});

describe("status bar", () => {
  it("shows the open count from Status once the first load finishes, without the sidebar", async () => {
    const h = createHarness({ hidden: true, script: script() });
    expect(h.statusBar()).toBeNull();

    await h.start();

    expect(h.posted).toEqual([]); // no page attached: nothing posted
    expect(argvs(h)).toEqual([LIST]);
    expect(h.statusBar()).toMatch(/^\d+ open$/);
    const expected = (JSON.parse(listJson) as Array<{ status?: string }>).filter((t) => t.status === "open").length;
    expect(h.statusBar()).toBe(`${expected} open`);
  });

  it("follows the count after a write", async () => {
    let closed = false;
    const h = createHarness({
      script: (inv) => {
        if (inv.args[0] === "list" && inv.args.includes("--json")) {
          const tickets = JSON.parse(listJson) as Array<{ status?: string }>;
          return ok(JSON.stringify(closed ? tickets.map((t) => ({ ...t, status: "closed" })) : tickets));
        }
        if (inv.args[0] === "state") closed = true;
        return script()(inv);
      },
    });
    await h.start();
    const before = h.statusBar();

    await h.send({ command: "setState", id: "abc", value: "resolved" });

    expect(before).not.toBe("0 open");
    expect(h.statusBar()).toBe("0 open");
  });

  it('shows "ti not found" when ti cannot be located', async () => {
    const h = createHarness({ executables: [], script: script() });

    await h.start();

    expect(h.statusBar()).toBe("ti not found");
  });

  it("is hidden with no Root, with Git disabled and in Restricted Mode", async () => {
    for (const opts of [{ root: null }, { gitEnabled: false }, { trusted: false }]) {
      const h = createHarness({ ...opts, script: script() });
      await h.start();
      expect(h.statusBar()).toBeNull();
    }
  });

  it("appears when the workspace is trusted later", async () => {
    const h = createHarness({ trusted: false, script: script() });
    await h.start();

    h.trust.grant();
    await h.idle();

    expect(h.statusBar()).toMatch(/^\d+ open$/);
  });

  it("says so when the load fails", async () => {
    const h = createHarness({ script: (inv) => (inv.args[0] === "list" ? fail("boom") : script()(inv)) });

    await h.start();

    expect(h.statusBar()).toBe("ti error");
  });
});

describe("Reload View", () => {
  it("asks VS Code to rebuild the page and starts nothing itself while a page exists", async () => {
    const h = createHarness({ script: script() });

    await h.command("reloadView");

    expect(h.reloads()).toBe(1);
    expect(h.runner.all).toEqual([]);
  });

  it("just refreshes when no page exists yet", async () => {
    const h = createHarness({ hidden: true, script: script() });

    await h.command("reloadView");

    expect(h.reloads()).toBe(0);
    expect(argvs(h)).toEqual([LIST]);
  });

  it("the page's error-state Reload button does the same", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "reloadView" });

    expect(h.reloads()).toBe(1);
  });

  it("a rebuilt page starts clean: the drawer is closed and stops following reloads", async () => {
    const h = createHarness({ script: script() });
    await h.send({ command: "show", id: "abc" });
    await h.send({ command: "refresh" });
    const shows = () => h.runner.invocations.filter((i) => i.args[0] === "show").length;
    const before = shows();

    await h.send({ command: "reloadView" });
    await h.send({ command: "ready" });

    expect(shows()).toBe(before);
  });
});

describe("manifest", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

  it("contributes no default keybindings", () => {
    expect(pkg.contributes.keybindings).toBeUndefined();
  });

  it("puts every palette command in the manifest and Refresh and New in the view title", () => {
    const ids = pkg.contributes.commands.map((c: { command: string }) => c.command);
    expect(ids).toEqual([
      "ticgit.refresh",
      "ticgit.sync",
      "ticgit.push",
      "ticgit.importGh",
      "ticgit.newTicket",
      "ticgit.nextTicket",
      "ticgit.openInEditor",
      "ticgit.reloadView",
    ]);
    const title = pkg.contributes.menus["view/title"];
    expect(title.map((m: { command: string }) => m.command)).toEqual(["ticgit.refresh", "ticgit.newTicket"]);
    expect(title.every((m: { when: string }) => m.when === "view == ticgit.view")).toBe(true);
  });
});
