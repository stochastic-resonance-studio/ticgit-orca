import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TicgitClient } from "../src/cli/ticgitClient";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok, type Invocation, type Reply } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");

function script(write?: (inv: Invocation) => Reply) {
  return (inv: Invocation): Reply => {
    if (inv.exe === "git") return ok("me@example.com\n");
    if (inv.args[0] === "list" && inv.args.includes("--json")) return ok(listJson);
    if (inv.args[0] === "views" && inv.args.length === 1) return ok("");
    return write ? write(inv) : ok("");
  };
}

describe("TicgitClient.init (ticket 692da4)", () => {
  it("calls `ti init`", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.init();

    expect(capturedArgs).toEqual(["init"]);
  });
});

describe("initialized root detection and in-panel init (ticket 692da4)", () => {
  it("skips list and posts initialized: false for uninitialized root", async () => {
    const h = createHarness({ initialized: false, script: script() });

    await h.start();

    const listCalls = h.runner.invocations.filter((i) => i.args[0] === "list");
    expect(listCalls).toEqual([]);

    const states = h.stateMessages();
    const last = states[states.length - 1];
    expect(last.initialized).toBe(false);
    expect(last.tickets).toEqual([]);
    expect(last.error).toBe("");
  });

  it("lists tickets and posts initialized: true by default", async () => {
    const h = createHarness({ script: script() });

    await h.start();

    const listCalls = h.runner.invocations.filter((i) => i.args[0] === "list");
    expect(listCalls.length).toBeGreaterThan(0);

    const states = h.stateMessages();
    const last = states[states.length - 1];
    expect(last.initialized).toBe(true);
    expect(last.tickets.length).toBeGreaterThan(0);
  });

  it("asks for confirmation on init and cancels when user declines", async () => {
    const h = createHarness({ initialized: false, confirmAnswer: false, script: script() });

    await h.send({ command: "init" });

    expect(h.confirmations()).toEqual([
      {
        message:
          "Initialize TicGit in this repository? This runs `ti init`, which creates the ticket metadata store. It does not change your working tree.",
        button: "Initialize",
      },
    ]);
    const initCalls = h.runner.invocations.filter((i) => i.args[0] === "init");
    expect(initCalls).toEqual([]);
  });

  it("runs `ti init` when confirmed, reloads, and posts success notification", async () => {
    let initDone = false;
    const h = createHarness({
      root: "/work/repo",
      initialized: () => initDone,
      confirmAnswer: true,
      script: (inv) => {
        if (inv.args[0] === "init") {
          initDone = true;
          return ok("");
        }
        return script()(inv);
      },
    });

    await h.send({ command: "init" });

    const initInvs = h.runner.invocations.filter((i) => i.args[0] === "init");
    expect(initInvs).toHaveLength(1);
    expect(initInvs[0]?.exe).toBe(DEFAULT_TI);
    expect(initInvs[0]?.cwd).toBe("/work/repo");

    expect(h.notifications()).toEqual([
      {
        level: "info",
        message: "TicGit: Repository initialized. This repo is now tracking tickets with TicGit.",
        buttons: [],
      },
    ]);

    const states = h.stateMessages();
    const last = states[states.length - 1];
    expect(last.initialized).toBe(true);
    const listCalls = h.runner.invocations.filter((i) => i.args[0] === "list");
    expect(listCalls.length).toBeGreaterThan(0);
  });

  it("raises warning with Open Output button when `ti init` fails", async () => {
    const h = createHarness({
      initialized: false,
      confirmAnswer: true,
      script: script((inv) => (inv.args[0] === "init" ? fail("not a git repository") : ok(""))),
    });

    await h.send({ command: "init" });

    expect(h.notifications()).toEqual([
      {
        level: "warning",
        message: "TicGit: Couldn't initialize TicGit. `ti init` failed. Make sure this folder is a git repository, then retry.",
        buttons: ["Open Output"],
      },
    ]);
  });

  it("resets initialized state when switching from uninitialized to initialized root", async () => {
    const h = createHarness({
      roots: ["/work/repo1", "/work/repo2"],
      initialized: (r) => r === "/work/repo2",
      script: script(),
    });

    await h.start();
    const state1 = h.stateMessages()[h.stateMessages().length - 1];
    expect(state1.activeRoot).toBe("/work/repo1");
    expect(state1.initialized).toBe(false);

    await h.send({ command: "setRoot", root: "/work/repo2" });
    const state2 = h.stateMessages()[h.stateMessages().length - 1];
    expect(state2.activeRoot).toBe("/work/repo2");
    expect(state2.initialized).toBe(true);
    expect(state2.tickets.length).toBeGreaterThan(0);
  });

  it("shows 'not initialized' in status bar for uninitialized root", async () => {
    const h = createHarness({ initialized: false, script: script() });

    await h.start();

    expect(h.statusBar()).toBe("not initialized");
  });
});
