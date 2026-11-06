import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok } from "./support/fakeCommandRunner";
import type { Invocation, Reply } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");

type Harness = ReturnType<typeof createHarness>;
const argvs = (h: Harness) => h.runner.invocations.map((i) => i.args);
const META_PROBE = ["config", "--get-regexp", "remote\\..*\\.meta"];
const isMetaProbe = (inv: Invocation) => inv.exe === "git" && inv.args[1] === "--get-regexp";
const isGhProbe = (inv: Invocation) => inv.exe === "gh";
const metaProbes = (h: Harness) => h.runner.all.filter(isMetaProbe);
const ghProbes = (h: Harness) => h.runner.all.filter(isGhProbe);

interface ScriptOpts {
  /** Answer for the sync/push/import command itself (default success). */
  write?: (inv: Invocation) => Reply;
  meta?: Reply | ((inv: Invocation) => Reply);
  gh?: Reply | Error;
}

/** ti answering `list` from the fixture; the meta-remote and `gh` probes from `opts`. */
function script(opts: ScriptOpts = {}) {
  return (inv: Invocation): Reply => {
    if (isGhProbe(inv)) return opts.gh ?? ok("gh version 2.50.0\n");
    if (isMetaProbe(inv)) {
      const m = opts.meta ?? ok("remote.origin.meta true\n");
      return typeof m === "function" ? m(inv) : m;
    }
    if (inv.exe === "git") return ok("me@example.com\n");
    if (inv.args[0] === "list" && inv.args.includes("--json")) return ok(listJson);
    if (inv.args[0] === "views" && inv.args.length === 1) return ok("");
    return opts.write ? opts.write(inv) : ok("");
  };
}

describe("sync, push and import through the webview bridge", () => {
  it("runs `ti sync` in the Root, then reloads the list", async () => {
    const h = createHarness({ root: "/work/repo", script: script() });

    await h.send({ command: "sync" });

    expect(argvs(h)).toEqual([["sync", "--json"], ["list", "--all", "--subissues", "--json"]]);
    expect(h.runner.invocations.every((i) => i.exe === DEFAULT_TI && i.cwd === "/work/repo")).toBe(true);
  });

  it("runs `ti push`", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "push" });

    expect(argvs(h)).toEqual([["push", "--json"], ["list", "--all", "--subissues", "--json"]]);
  });

  it("runs `ti import gh`", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "importGh" });

    expect(argvs(h)).toEqual([["import", "gh"], ["list", "--all", "--subissues", "--json"]]);
  });

  it.each([
    ["sync", "TicGit: Sync complete. Ticket metadata is in sync with the remote."],
    ["push", "TicGit: Push complete. Local ticket changes were pushed to the remote."],
    ["importGh", "TicGit: Import complete. Finished importing issues from GitHub."],
  ])("raises a native info message when %s succeeds", async (command, message) => {
    const h = createHarness({ script: script() });

    await h.send({ command });

    expect(h.notifications()).toEqual([{ level: "info", message, buttons: [] }]);
  });

  describe("reporting what the sync did (ticket 0352e0)", () => {
    const syncJson = (o: object) => ok(JSON.stringify({ remote: "origin", pulled: [], updated: [], pushed_total: 9, push_retries: 0, ...o }));
    const withJson = (command: "sync" | "push", reply: Reply) =>
      createHarness({ script: script({ write: (inv) => (inv.args[0] === command ? reply : ok("")) }) });
    const ref = (id: string, title: string) => ({ id: `${id}000000-0000-0000-0000-000000000000`, title });
    const SYNC = "TicGit: Sync complete. Ticket metadata is in sync with the remote.";
    const PUSH = "TicGit: Push complete. Local ticket changes were pushed to the remote.";
    const RETRY = "The remote changed during the push, so TicGit merged and retried.";

    it("keeps today's sync text when nothing arrived and nothing was retried", async () => {
      const h = withJson("sync", syncJson({}));

      await h.send({ command: "sync" });

      expect(h.notifications()).toEqual([{ level: "info", message: SYNC, buttons: [] }]);
      expect(h.output()).toBe("");
    });

    it.each([
      ["new only", { pulled: [ref("aaaaaa", "A")] }, "1 new, 0 updated ticket(s)."],
      ["updated only", { updated: [ref("bbbbbb", "B"), ref("cccccc", "C")] }, "0 new, 2 updated ticket(s)."],
      ["both", { pulled: [ref("aaaaaa", "A")], updated: [ref("bbbbbb", "B")] }, "1 new, 1 updated ticket(s)."],
    ])("appends the counts to the sync toast when %s arrived", async (_why, fields, counts) => {
      const h = withJson("sync", syncJson(fields));

      await h.send({ command: "sync" });

      expect(h.notifications()).toEqual([{ level: "info", message: `${SYNC} ${counts}`, buttons: ["Open Output"] }]);
    });

    it("lists the arrived titles in the Output channel, not the toast", async () => {
      const h = withJson("sync", syncJson({ pulled: [ref("aaaaaa", "Brand new")], updated: [ref("bbbbbb", "Edited elsewhere")] }));

      await h.send({ command: "sync" });
      h.clickButton(0, "Open Output");

      expect(h.notifications()[0]!.message).not.toContain("Brand new");
      expect(h.output()).toContain("aaaaaa  Brand new");
      expect(h.output()).toContain("bbbbbb  Edited elsewhere");
      expect(h.outputShown()).toBe(1);
    });

    it("adds the retry sentence to the sync toast, as info with no Output action when nothing arrived", async () => {
      const h = withJson("sync", syncJson({ push_retries: 2 }));

      await h.send({ command: "sync" });

      expect(h.notifications()).toEqual([{ level: "info", message: `${SYNC} ${RETRY}`, buttons: [] }]);
    });

    it("puts counts before the retry sentence", async () => {
      const h = withJson("sync", syncJson({ pulled: [ref("aaaaaa", "A")], push_retries: 1 }));

      await h.send({ command: "sync" });

      expect(h.notifications()[0]!.message).toBe(`${SYNC} 1 new, 0 updated ticket(s). ${RETRY}`);
    });

    it("gives the push toast only the retry sentence", async () => {
      const h = withJson("push", syncJson({ push_retries: 3 }));

      await h.send({ command: "push" });

      expect(h.notifications()).toEqual([{ level: "info", message: `${PUSH} ${RETRY}`, buttons: [] }]);
    });

    it("never counts arrivals on a push, whatever its output carries", async () => {
      const h = withJson("push", syncJson({ pulled: [ref("aaaaaa", "A")], updated: [ref("bbbbbb", "B")] }));

      await h.send({ command: "push" });

      expect(h.notifications()).toEqual([{ level: "info", message: PUSH, buttons: [] }]);
    });

    it("leaves the push toast alone when nothing was retried", async () => {
      const h = withJson("push", syncJson({}));

      await h.send({ command: "push" });

      expect(h.notifications()).toEqual([{ level: "info", message: PUSH, buttons: [] }]);
    });

    it.each(["sync", "push"] as const)("falls back to the fixed text when %s output is not JSON, and still succeeds", async (command) => {
      const h = withJson(command, ok("Push: 3 ticket(s) synced.\nDone.\n"));

      await h.send({ command });

      expect(h.notifications()).toEqual([{ level: "info", message: command === "sync" ? SYNC : PUSH, buttons: [] }]);
    });
  });

  it("spawns nothing while untrusted or with no Root", async () => {
    const untrusted = createHarness({ trusted: false, script: script() });
    const rootless = createHarness({ root: null, script: script() });

    for (const command of ["sync", "push", "importGh"]) {
      await untrusted.send({ command });
      await rootless.send({ command });
    }

    expect(untrusted.runner.all).toEqual([]);
    expect(rootless.runner.all).toEqual([]);
    expect(untrusted.notifications()).toEqual([]);
    expect(rootless.notifications()).toEqual([]);
  });
});

describe("sync, push and import failures through the webview bridge", () => {
  it.each(["sync", "push"])("maps a missing meta remote on %s to an actionable warning", async (command) => {
    const h = createHarness({ script: script({ write: () => fail("Error: git-meta error: no metadata remotes configured") }) });

    await h.send({ command });

    expect(h.notifications()).toEqual([
      {
        level: "warning",
        message:
          "TicGit: No sync remote configured. TicGit has no git-meta remote to sync with. Run `ti init` in this repo (with a git remote configured) to enable ticket sync, then retry.",
        buttons: ["Open Output"],
      },
    ]);
  });

  it.each(["sync", "push"])("maps a push rejected after retries on %s to a retry-sync warning (ticket 534284)", async (command) => {
    const raw =
      "Error: push to origin rejected as non-fast-forward after 5 attempt(s): the remote meta ref kept advancing under us. Nothing was lost locally; run `ti sync` again.";
    const h = createHarness({ script: script({ write: () => fail(raw) }) });

    await h.send({ command });

    expect(h.notifications()).toEqual([
      {
        level: "warning",
        message:
          "TicGit: Another clone pushed first. Ticket changes kept arriving on the remote while TicGit was pushing, so it gave up. Nothing was lost locally. Run Sync again.",
        buttons: ["Open Output"],
      },
    ]);
  });

  it.each(["sync", "push"])("maps a verify-gate refusal on %s to a reindex warning (ticket 534284)", async (command) => {
    const raw =
      "Error: refusing to push: 1 of 12 ticket(s) failed `ti verify`:\n  ab12cd: bad\nFix the store (e.g. `ti reindex`) or re-run with --no-verify.";
    const h = createHarness({ script: script({ write: () => fail(raw) }) });

    await h.send({ command });

    expect(h.notifications()).toEqual([
      {
        level: "warning",
        message:
          "TicGit: Ticket data failed verification. TicGit refused to push because the local ticket store failed `ti verify`. Run `ti reindex` in a terminal, then retry. Open Output for the details.",
        buttons: ["Open Output"],
      },
    ]);
  });

  it("matches the missing-remote text regardless of case", async () => {
    const h = createHarness({ script: script({ write: () => fail("NO METADATA REMOTES CONFIGURED") }) });

    await h.send({ command: "push" });

    expect(h.notifications()[0]!.message).toContain("TicGit: No sync remote configured.");
  });

  it("maps any import failure to the gh guidance", async () => {
    const h = createHarness({ script: script({ write: () => fail("some gh failure") }) });

    await h.send({ command: "importGh" });

    expect(h.notifications()).toEqual([
      {
        level: "warning",
        message:
          "TicGit: GitHub import unavailable. GitHub import needs the `gh` CLI installed and authenticated, and a GitHub repo. Install/auth gh, then retry.",
        buttons: ["Open Output"],
      },
    ]);
  });

  it("raises a native error carrying the raw message for an unknown sync failure", async () => {
    const h = createHarness({ script: script({ write: () => fail("fatal: unrelated failure") }) });

    await h.send({ command: "sync" });

    expect(h.notifications()).toEqual([
      { level: "error", message: "TicGit: Command didn't complete. fatal: unrelated failure", buttons: ["Open Output"] },
    ]);
  });

  it("does not let a sync label hide the friendly text of a per-ticket error", async () => {
    const h = createHarness({ script: script({ write: () => fail("Error: ticket prefix `zz` matches no ticket") }) });

    await h.send({ command: "sync" });

    expect(h.notifications()[0]).toMatchObject({ level: "warning" });
    expect(h.notifications()[0]!.message).toContain("TicGit: Ticket not found.");
  });

  it("writes the full stderr to the TicGit output channel and reveals it from the button", async () => {
    const stderr = "Error: git-meta error: no metadata remotes configured\n  hint: run ti init\n";
    const h = createHarness({ script: script({ write: () => fail(stderr, 2) }) });

    await h.send({ command: "sync" });
    h.clickButton(0, "Open Output");

    expect(h.output()).toContain("ti sync --json failed (exit 2)");
    expect(h.output()).toContain(stderr);
    expect(h.outputShown()).toBe(1);
  });

  it("still reloads the list after a failure and raises no success message", async () => {
    const h = createHarness({ script: script({ write: () => fail("nope") }) });

    await h.send({ command: "sync" });

    expect(argvs(h)).toEqual([["sync", "--json"], ["list", "--all", "--subissues", "--json"]]);
    expect(h.notifications().map((n) => n.level)).toEqual(["error"]);
    expect(h.lastState().loading).toBe(false);
  });

  it("offers Open Settings when `ti` is missing", async () => {
    const h = createHarness({ script: script(), executables: [] });

    await h.send({ command: "sync" });

    expect(h.notifications()).toEqual([
      { level: "warning", message: "TicGit: `ti` not found. Install the ti CLI or set its path in the TicGit UI settings.", buttons: ["Open Settings"] },
    ]);
    expect(h.runner.all).toEqual([]);
  });
});

describe("prerequisite flags in the state posted to the page", () => {
  it("probes the meta remote with `git config --get-regexp` in the Root", async () => {
    const h = createHarness({ root: "/work/repo", script: script() });

    await h.send({ command: "refresh" });

    expect(metaProbes(h)).toEqual([{ exe: "git", args: META_PROBE, cwd: "/work/repo" }]);
    expect(h.lastState().metaRemoteConfigured).toBe(true);
  });

  it("reports a configured meta remote when some remote's meta flag is true", async () => {
    const h = createHarness({ script: script({ meta: ok("remote.origin.meta false\nremote.backup.meta true\n") }) });

    await h.send({ command: "refresh" });

    expect(h.lastState().metaRemoteConfigured).toBe(true);
  });

  it.each([
    ["git config finds no match (exit 1)", fail("", 1)],
    ["the only meta flag is false", ok("remote.origin.meta false\n")],
    ["the probe output is not a remote meta entry", ok('{"title": "meta", "flag": true}\n')],
    ["git cannot be run", new Error("spawn git ENOENT")],
  ])("reports no meta remote when %s", async (_why, meta) => {
    const h = createHarness({ script: script({ meta }) });

    await h.send({ command: "refresh" });

    expect(h.lastState().metaRemoteConfigured).toBe(false);
    expect(h.lastState().tickets).toHaveLength(2);
  });

  it("probes `gh --version` in the Root", async () => {
    const h = createHarness({ root: "/work/repo", script: script() });

    await h.send({ command: "refresh" });

    expect(ghProbes(h)).toEqual([{ exe: "gh", args: ["--version"], cwd: "/work/repo" }]);
    expect(h.lastState().ghAvailable).toBe(true);
  });

  it.each([
    ["exits nonzero", fail("not found", 127)],
    ["cannot be spawned", new Error("spawn gh ENOENT")],
  ])("reports gh missing when the probe %s", async (_why, gh) => {
    const h = createHarness({ script: script({ gh }) });

    await h.send({ command: "refresh" });

    expect(h.lastState().ghAvailable).toBe(false);
    expect(h.lastState().tickets).toHaveLength(2);
  });

  it("probes gh once per session, even when it is missing", async () => {
    const h = createHarness({ roots: ["/a", "/b"], script: script({ gh: fail("", 127) }) });

    await h.send({ command: "refresh" });
    await h.send({ command: "refresh" });
    await h.send({ command: "setRoot", root: "/b" });

    expect(ghProbes(h)).toHaveLength(1);
    expect(h.lastState().ghAvailable).toBe(false);
  });

  it("probes a configured meta remote once per Root", async () => {
    const h = createHarness({ roots: ["/a", "/b"], script: script() });

    await h.send({ command: "refresh" });
    await h.send({ command: "refresh" });
    await h.send({ command: "setRoot", root: "/b" });
    await h.send({ command: "refresh" });
    await h.send({ command: "setRoot", root: "/a" });

    expect(metaProbes(h).map((i) => i.cwd)).toEqual(["/a", "/b"]);
  });

  it("keeps probing while there is no meta remote, so `ti init` in a terminal is noticed", async () => {
    let configured = false;
    const h = createHarness({ script: script({ meta: () => (configured ? ok("remote.origin.meta true\n") : fail("", 1)) }) });
    await h.send({ command: "refresh" });
    expect(h.lastState().metaRemoteConfigured).toBe(false);

    configured = true;
    await h.send({ command: "refresh" });

    expect(h.lastState().metaRemoteConfigured).toBe(true);
  });

  it("gives each Root its own meta flag", async () => {
    const h = createHarness({
      roots: ["/a", "/b"],
      script: script({ meta: (inv) => (inv.cwd === "/a" ? ok("remote.origin.meta true\n") : fail("", 1)) }),
    });

    await h.send({ command: "refresh" });
    expect(h.lastState().metaRemoteConfigured).toBe(true);
    await h.send({ command: "setRoot", root: "/b" });

    expect(h.lastState().metaRemoteConfigured).toBe(false);
  });

  it("does not probe when `ti` is missing or the workspace is untrusted", async () => {
    const missing = createHarness({ script: script(), executables: [] });
    const untrusted = createHarness({ trusted: false, script: script() });

    await missing.send({ command: "refresh" });
    await untrusted.send({ command: "refresh" });

    for (const h of [missing, untrusted]) {
      expect(metaProbes(h)).toEqual([]);
      expect(ghProbes(h)).toEqual([]);
    }
  });

  it("does not let a write re-probe a cached prerequisite", async () => {
    const h = createHarness({ script: script() });
    await h.send({ command: "refresh" });

    await h.send({ command: "sync" });
    await h.send({ command: "push" });

    expect(metaProbes(h)).toHaveLength(1);
    expect(ghProbes(h)).toHaveLength(1);
  });
});
