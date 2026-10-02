import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok } from "./support/fakeCommandRunner";
import type { Invocation, Reply } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const showJson = readFileSync(new URL("./fixtures/show.json", import.meta.url), "utf8");
const ID = "a1b2c3d4-0000-4000-8000-000000000001";
const READS = ["list", "show"];

/** ti answering reads from fixtures; every other subcommand is a write handled by `write`. */
function tiScript(write: (inv: Invocation) => Reply = () => ok(""), shown: { json: string } = { json: showJson }) {
  return (inv: Invocation) => (inv.args[0] === "show" ? ok(shown.json) : inv.args[0] === "list" ? ok(listJson) : write(inv));
}

type Harness = ReturnType<typeof createHarness>;
const writes = (h: Harness) => h.runner.invocations.filter((i) => !READS.includes(i.args[0]!));
const argvs = (h: Harness) => h.runner.invocations.map((i) => i.args);

describe("single-field writes through the webview bridge", () => {
  it.each([
    ["setState", { id: ID, value: "review" }, ["state", "review", "--ticket", ID]],
    ["assign", { id: ID, value: "you@example.com" }, ["assign", "you@example.com", "--ticket", ID]],
    ["assign", { id: ID, value: "" }, ["assign", "--clear", "--ticket", ID]],
    ["setPoints", { id: ID, value: "5" }, ["points", "5", "--ticket", ID]],
    ["setPriority", { id: ID, value: "2" }, ["priority", "2", "--ticket", ID]],
    ["setPriority", { id: ID, value: "" }, ["priority", "--clear", "--ticket", ID]],
    ["setPriority", { id: ID }, ["priority", "--clear", "--ticket", ID]],
    ["comment", { id: ID, value: "looking into it" }, ["comment", "--ticket", ID, "--", "looking into it"]],
    ["comment", { id: ID, value: "-1 on this" }, ["comment", "--ticket", ID, "--", "-1 on this"]],
    ["checkout", { id: ID }, ["checkout", ID]],
    ["close", { id: ID }, ["close", ID]],
  ])("%s runs the exact ti invocation in the root", async (command, args, argv) => {
    const h = createHarness({ root: "/work/repo", script: tiScript() });

    await h.send({ command, ...args });

    expect(writes(h)).toEqual([{ exe: DEFAULT_TI, args: argv, cwd: "/work/repo" }]);
  });

  it("refreshes the ticket list after the write, and posts the reloaded state", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "setState", id: ID, value: "review" });

    expect(argvs(h)).toEqual([
      ["state", "review", "--ticket", ID],
      ["list", "--all", "--subissues", "--json"],
    ]);
    expect(h.lastState().tickets.length).toBeGreaterThan(0);
    expect(h.lastState().loading).toBe(false);
  });

  it("refreshes the open drawer after the write", async () => {
    const shown = { json: showJson };
    const h = createHarness({
      script: tiScript(() => {
        shown.json = JSON.stringify({ ...JSON.parse(showJson), state: "review" });
        return ok("");
      }, shown),
    });
    await h.send({ command: "show", id: ID });

    await h.send({ command: "setState", id: ID, value: "review" });

    const details = h.posted.filter((m) => m.command === "detail");
    expect(details).toHaveLength(2);
    expect(details.at(-1).ticket).toMatchObject({ id: ID, state: "review" });
  });

  it("raises no notification for a write the UI already shows", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "setState", id: ID, value: "review" });
    await h.send({ command: "assign", id: ID, value: "you@example.com" });
    await h.send({ command: "setPoints", id: ID, value: "3" });
    await h.send({ command: "comment", id: ID, value: "hi" });

    expect(h.notifications()).toEqual([]);
  });

  it("confirms a checkout, which changes nothing visible", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "checkout", id: ID });

    expect(h.notifications()).toEqual([
      { level: "info", message: "TicGit: Ticket checked out. Later `ti` commands in a terminal now default to it.", buttons: [] },
    ]);
  });

  it("confirms a close with an info notification", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "close", id: ID });

    expect(h.notifications()).toEqual([
      { level: "info", message: "TicGit: Ticket closed. Ticket state was set to resolved.", buttons: [] },
    ]);
  });

  it("refreshes the ticket list after close, and posts the reloaded state", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "close", id: ID });

    expect(argvs(h)).toEqual([
      ["close", ID],
      ["list", "--all", "--subissues", "--json"],
    ]);
    expect(h.lastState().tickets.length).toBeGreaterThan(0);
    expect(h.lastState().loading).toBe(false);
  });

  it("writes run one after another, each followed by its own refresh", async () => {
    const h = createHarness({ script: tiScript() });

    await Promise.all([
      h.send({ command: "setState", id: ID, value: "review" }),
      h.send({ command: "setPoints", id: ID, value: "8" }),
    ]);

    expect(argvs(h).map((a) => a[0])).toEqual(["state", "list", "points", "list"]);
  });

  it("ignores writes with no ticket id, or a blank value where one is required", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "setState", value: "review" });
    await h.send({ command: "setState", id: 7, value: "review" });
    await h.send({ command: "setState", id: "", value: "review" });
    await h.send({ command: "setState", id: ID, value: "  " });
    await h.send({ command: "setPoints", id: ID });
    await h.send({ command: "setPriority", value: "2" });
    await h.send({ command: "setPriority", id: "  ", value: "2" });
    await h.send({ command: "comment", id: ID, value: "   " });
    await h.send({ command: "checkout" });
    await h.send({ command: "close" });
    await h.send({ command: "close", id: "" });
    await h.send({ command: "close", id: "   " });
    await h.send({ command: "assign", value: "x" });

    expect(h.runner.invocations).toEqual([]);
    expect(h.notifications()).toEqual([]);
  });

  it("spawns nothing while the workspace is untrusted", async () => {
    const h = createHarness({ trusted: false, script: tiScript() });

    await h.send({ command: "setState", id: ID, value: "review" });

    expect(h.runner.invocations).toEqual([]);
    expect(h.notifications()).toEqual([]);
  });

  it("spawns nothing when there is no Root", async () => {
    const h = createHarness({ root: null, script: tiScript() });

    await h.send({ command: "setState", id: ID, value: "review" });

    expect(h.runner.invocations).toEqual([]);
  });
});

describe("write failures through the webview bridge", () => {
  it("shows friendly text with an Open Output button for a known failure", async () => {
    const h = createHarness({ script: tiScript(() => fail("Error: ticket prefix `zzzzzz` matches no ticket")) });

    await h.send({ command: "setState", id: "zzzzzz", value: "review" });

    expect(h.notifications()).toEqual([
      {
        level: "warning",
        message: "TicGit: Ticket not found. No ticket matches that id. It may have been removed; refresh and try again.",
        buttons: ["Open Output"],
      },
    ]);
  });

  it("reports write failure notification for close", async () => {
    const h = createHarness({ script: tiScript(() => fail("Error: ticket prefix `zzzzzz` matches no ticket")) });

    await h.send({ command: "close", id: "zzzzzz" });

    expect(h.notifications()).toEqual([
      {
        level: "warning",
        message: "TicGit: Ticket not found. No ticket matches that id. It may have been removed; refresh and try again.",
        buttons: ["Open Output"],
      },
    ]);
  });

  it.each([
    ["Error: ticket prefix `0` is ambiguous: matches 3 tickets", "Ambiguous ticket id"],
    ["Error: invalid ticket state `bogus` (expected one of: new, assigned)", "Not a valid state"],
    ["error: invalid value 'x' for '[POINTS]': invalid digit found in string", "Points must be a whole number"],
    ["ERROR: TICKET PREFIX `X` MATCHES NO TICKET", "Ticket not found"],
  ])("maps %j to %s", async (stderr, title) => {
    const h = createHarness({ script: tiScript(() => fail(stderr)) });

    await h.send({ command: "setPoints", id: ID, value: "x" });

    expect(h.notifications()).toHaveLength(1);
    expect(h.notifications()[0]!.level).toBe("warning");
    expect(h.notifications()[0]!.message).toContain(`TicGit: ${title}.`);
  });

  it("raises a native error carrying the raw message for an unknown failure", async () => {
    const h = createHarness({ script: tiScript(() => fail("fatal: something unexpected")) });

    await h.send({ command: "checkout", id: ID });

    expect(h.notifications()).toEqual([
      { level: "error", message: "TicGit: Command didn't complete. fatal: something unexpected", buttons: ["Open Output"] },
    ]);
  });

  it("writes the full stderr to the TicGit output channel", async () => {
    const stderr = "Error: boom\n  caused by: line two\n  caused by: line three\n";
    const h = createHarness({ script: tiScript(() => fail(stderr, 3)) });

    await h.send({ command: "comment", id: ID, value: "hi" });

    expect(h.output()).toContain("ti comment --ticket");
    expect(h.output()).toContain("exit 3");
    expect(h.output()).toContain(stderr);
  });

  it("reveals the output channel when Open Output is clicked", async () => {
    const h = createHarness({ script: tiScript(() => fail("nope")) });
    await h.send({ command: "checkout", id: ID });
    expect(h.outputShown()).toBe(0);

    h.clickButton(0, "Open Output");

    expect(h.outputShown()).toBe(1);
  });

  it("still refreshes the list and drawer after a failure, so the UI shows ti's truth", async () => {
    const h = createHarness({ script: tiScript(() => fail("nope")) });
    await h.send({ command: "show", id: ID });

    await h.send({ command: "setState", id: ID, value: "review" });

    expect(argvs(h).map((a) => a[0])).toEqual(["show", "state", "list", "show"]);
    expect(h.lastState().loading).toBe(false);
  });

  it("reports an unexpected exception from the runner as a native error", async () => {
    const h = createHarness({ script: tiScript(() => new Error("EPIPE: broken pipe")) });

    await h.send({ command: "checkout", id: ID });

    expect(h.notifications()).toEqual([
      { level: "error", message: "TicGit: Unexpected error. EPIPE: broken pipe", buttons: ["Open Output"] },
    ]);
    expect(h.output()).toContain("EPIPE: broken pipe");
  });

  it("points at the binary-path setting when ti cannot be found", async () => {
    const h = createHarness({ executables: [], script: tiScript() });

    await h.send({ command: "setState", id: ID, value: "review" });

    expect(h.runner.invocations).toEqual([]);
    expect(h.notifications()).toEqual([
      {
        level: "warning",
        message: "TicGit: `ti` not found. Install the ti CLI or set its path in the TicGit UI settings.",
        buttons: ["Open Settings"],
      },
    ]);
    h.clickButton(0, "Open Settings");
    expect(h.openedSettings).toEqual(["ticgit.binaryPath"]);
  });

  it("treats a ti that vanishes at spawn time as not found", async () => {
    const enoent = Object.assign(new Error("spawn ti ENOENT"), { code: "ENOENT" });
    const h = createHarness({ script: tiScript(() => enoent) });

    await h.send({ command: "checkout", id: ID });

    expect(h.notifications()).toHaveLength(1);
    expect(h.notifications()[0]).toMatchObject({ level: "warning", buttons: ["Open Settings"] });
  });
});
