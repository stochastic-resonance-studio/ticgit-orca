import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseInbound } from "../src/host/inbound";
import { TicgitClient } from "../src/cli/ticgitClient";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok, type Invocation, type Reply } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const showJson = readFileSync(new URL("./fixtures/show.json", import.meta.url), "utf8");
const ID = "a1b2c3d4-0000-4000-8000-000000000001";

function tiScript(nextReply: Reply = ok(showJson)) {
  return (inv: Invocation): Reply => {
    if (inv.args[0] === "next") return nextReply;
    if (inv.args[0] === "show") return ok(showJson);
    if (inv.args[0] === "list") return ok(listJson);
    if (inv.args[0] === "views") return ok("");
    if (inv.exe === "git") return ok("me@example.com\n");
    return ok("");
  };
}

describe("TicgitClient.next", () => {
  it("requests json and parses the picked ticket", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: showJson, stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const ticket = await client.next();

    expect(capturedArgs).toEqual(["next", "--json"]);
    expect(ticket).not.toBeNull();
    expect(ticket?.id).toBe(ID);
  });

  it("passes optional tag and assigned filters", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: showJson, stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.next("bug", "me@example.com");

    expect(capturedArgs).toEqual(["next", "--tag", "bug", "--assigned", "me@example.com", "--json"]);
  });

  it("returns null when stdout is { next: null }", async () => {
    const client = new TicgitClient(
      {
        run: async () => ({ exitCode: 0, stdout: '{"next":null}\n', stderr: "" }),
      },
      () => "ti",
      "/repo",
    );

    const ticket = await client.next();

    expect(ticket).toBeNull();
  });
});

describe("parseInbound next command", () => {
  it("parses { command: 'next' }", () => {
    expect(parseInbound({ command: "next" })).toEqual({ command: "next" });
  });
});

describe("next message through the webview bridge", () => {
  it("runs ti next --json, refreshes, and posts goto with ticket id", async () => {
    const h = createHarness({ script: tiScript(ok(showJson)) });

    await h.send({ command: "next" });

    const nextInvocations = h.runner.invocations.filter((i) => i.args[0] === "next");
    expect(nextInvocations).toEqual([{ exe: DEFAULT_TI, args: ["next", "--json"], cwd: "/repo" }]);

    const listInvocations = h.runner.invocations.filter((i) => i.args[0] === "list");
    expect(listInvocations.length).toBeGreaterThan(0);

    const gotoMessages = h.posted.filter((m) => m.command === "goto");
    expect(gotoMessages).toEqual([{ command: "goto", id: ID }]);
    expect(h.notifications()).toEqual([]);
  });

  it("shows an info notification and does NOT refresh or post goto when no ticket is returned", async () => {
    const h = createHarness({ script: tiScript(ok('{"next":null}\n')) });

    await h.send({ command: "next" });

    const nextInvocations = h.runner.invocations.filter((i) => i.args[0] === "next");
    expect(nextInvocations).toHaveLength(1);

    const listInvocations = h.runner.invocations.filter((i) => i.args[0] === "list");
    expect(listInvocations).toEqual([]);

    const gotoMessages = h.posted.filter((m) => m.command === "goto");
    expect(gotoMessages).toEqual([]);

    expect(h.notifications()).toEqual([
      { level: "info", message: "TicGit: No ticket to work on next.", buttons: [] },
    ]);
  });

  it("reports failure and logs to output channel on nonzero exit", async () => {
    const h = createHarness({ script: tiScript(fail("Error: unexpected failure running next")) });

    await h.send({ command: "next" });

    expect(h.notifications()).toHaveLength(1);
    expect(h.notifications()[0]?.level).toBe("error");
    expect(h.notifications()[0]?.buttons).toEqual(["Open Output"]);
    expect(h.output()).toContain("unexpected failure running next");
  });

  it("warns when ti binary is missing", async () => {
    const h = createHarness({ executables: [], script: tiScript() });

    await h.send({ command: "next" });

    expect(h.notifications()).toHaveLength(1);
    expect(h.notifications()[0]?.level).toBe("warning");
    expect(h.notifications()[0]?.buttons).toEqual(["Open Settings"]);
  });
});

describe("nextTicket palette command", () => {
  it("runs next and posts goto to open webview", async () => {
    const h = createHarness({ script: tiScript(ok(showJson)) });

    await h.command("nextTicket");

    const gotoMessages = h.posted.filter((m) => m.command === "goto");
    expect(gotoMessages).toEqual([{ command: "goto", id: ID }]);
  });

  it("holds the goto request until the sidebar is first opened and ready", async () => {
    const h = createHarness({ hidden: true, script: tiScript(ok(showJson)) });

    await h.command("nextTicket");

    h.showView();
    expect(h.posted.filter((m) => m.command === "goto")).toEqual([]);

    await h.send({ command: "ready" });

    expect(h.posted.filter((m) => m.command === "goto")).toEqual([{ command: "goto", id: ID }]);

    // Delivered only once
    await h.send({ command: "ready" });
    expect(h.posted.filter((m) => m.command === "goto")).toHaveLength(1);
  });

  it("does not queue goto when next returns null with hidden view", async () => {
    const h = createHarness({ hidden: true, script: tiScript(ok('{"next":null}\n')) });

    await h.command("nextTicket");

    expect(h.notifications()).toEqual([
      { level: "info", message: "TicGit: No ticket to work on next.", buttons: [] },
    ]);

    h.showView();
    await h.send({ command: "ready" });

    expect(h.posted.filter((m) => m.command === "goto")).toEqual([]);
  });
});

describe("page UI next ticket wiring", () => {
  const html = readFileSync(new URL("../media/ticgit.body.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../media/ticgit.js", import.meta.url), "utf8");

  it("includes #btnNext button in toolbar between Filters and Refresh", () => {
    expect(html).toContain('id="btnNext"');
    const filtersIdx = html.indexOf('id="btnFilters"');
    const nextIdx = html.indexOf('id="btnNext"');
    const refreshIdx = html.indexOf('id="btnRefresh"');
    expect(filtersIdx).toBeGreaterThan(-1);
    expect(nextIdx).toBeGreaterThan(filtersIdx);
    expect(refreshIdx).toBeGreaterThan(nextIdx);
  });

  it("wires btnNext click and goto ticket handler in JS", () => {
    expect(js).toContain("el('btnNext').onclick = function () { closePop(); post({ command: 'next' }); };");
    expect(js).toContain("else if (m.command === 'goto') gotoTicket(m.id);");
    expect(js).toContain("function gotoTicket(id)");
  });
});
