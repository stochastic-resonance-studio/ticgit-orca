import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { ok } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const script = () => ok(listJson);

describe("ti binary location through the webview bridge", () => {
  it("runs the binary from the setting when it is executable, even if PATH has another", async () => {
    const h = createHarness({
      binaryPath: "/custom/ti",
      pathDirs: ["/opt/bin"],
      executables: ["/custom/ti", DEFAULT_TI],
      script,
    });

    await h.send({ command: "refresh" });

    expect(h.runner.invocations.map((i) => i.exe)).toEqual(["/custom/ti"]);
  });

  it("ignores a blank setting and searches PATH", async () => {
    const h = createHarness({ binaryPath: "   ", script });

    await h.send({ command: "refresh" });

    expect(h.runner.invocations.map((i) => i.exe)).toEqual([DEFAULT_TI]);
  });

  it("reports ti as missing, not another ti from PATH, when the setting is not an executable", async () => {
    const h = createHarness({ binaryPath: "/custom/missing", pathDirs: ["/opt/bin"], executables: [DEFAULT_TI], script });

    await h.send({ command: "refresh" });

    expect(h.runner.invocations).toEqual([]);
    expect(h.lastState()).toMatchObject({ binaryMissing: true, loading: false, tickets: [] });
  });

  it("does not run a write with another ti when the setting is not an executable, and points at the setting", async () => {
    const h = createHarness({ binaryPath: "/custom/missing", executables: [DEFAULT_TI], script });

    await h.send({ command: "comment", id: "abc", value: "hi" });

    expect(h.runner.invocations).toEqual([]);
    expect(h.notifications()).toEqual([
      { level: "warning", message: expect.stringContaining("not found"), buttons: ["Open Settings"] },
    ]);
  });

  it("searches PATH directories in order", async () => {
    const h = createHarness({
      pathDirs: ["/first", "/second"],
      executables: ["/second/ti", "/first/ti"],
      script,
    });

    await h.send({ command: "refresh" });

    expect(h.runner.invocations.map((i) => i.exe)).toEqual(["/first/ti"]);
  });

  it("prefers PATH over the common install directories", async () => {
    const h = createHarness({
      pathDirs: ["/opt/bin"],
      home: "/home/me",
      executables: ["/home/me/.cargo/bin/ti", DEFAULT_TI],
      script,
    });

    await h.send({ command: "refresh" });

    expect(h.runner.invocations.map((i) => i.exe)).toEqual([DEFAULT_TI]);
  });

  it.each([
    "/opt/homebrew/bin/ti",
    "/usr/local/bin/ti",
    "/home/me/.cargo/bin/ti",
    "/home/me/.local/bin/ti",
    "/home/me/bin/ti",
  ])("finds ti in the common install directory %s when it is not on PATH", async (found) => {
    const h = createHarness({ pathDirs: ["/elsewhere"], home: "/home/me", executables: [found], script });

    await h.send({ command: "refresh" });

    expect(h.runner.invocations.map((i) => i.exe)).toEqual([found]);
    expect(h.lastState().binaryMissing).toBe(false);
  });

  it("skips home-relative directories when there is no home", async () => {
    const h = createHarness({ pathDirs: [], home: "", executables: ["/.cargo/bin/ti"], script });

    await h.send({ command: "refresh" });

    expect(h.runner.invocations).toEqual([]);
    expect(h.lastState().binaryMissing).toBe(true);
  });

  it("reports ti as missing without spawning anything or throwing when it is nowhere", async () => {
    const h = createHarness({ executables: [], script });

    await h.send({ command: "refresh" });

    expect(h.runner.invocations).toEqual([]);
    expect(h.lastState()).toMatchObject({ binaryMissing: true, loading: false, tickets: [] });
  });

  it("recovers on the next refresh once ti becomes available", async () => {
    const executables: string[] = [];
    const h = createHarness({ executables, script });
    await h.send({ command: "refresh" });
    expect(h.lastState().binaryMissing).toBe(true);

    executables.push(DEFAULT_TI);
    await h.send({ command: "refresh" });

    expect(h.lastState()).toMatchObject({ binaryMissing: false });
    expect(h.lastState().tickets).toHaveLength(2);
  });

  it("opens the ticgit.binaryPath setting on request", async () => {
    const h = createHarness({ executables: [], script });

    await h.send({ command: "openTiSetting" });

    expect(h.openedSettings).toEqual(["ticgit.binaryPath"]);
  });
});

describe("untrusted workspace (Restricted Mode)", () => {
  it("posts the untrusted state and spawns nothing", async () => {
    const h = createHarness({ trusted: false, script });

    await h.send({ command: "ready" });
    await h.send({ command: "refresh" });
    await h.send({ command: "setRoot", root: "/repo" });

    expect(h.runner.invocations).toEqual([]);
    expect(h.lastState()).toMatchObject({ untrusted: true, tickets: [], loading: false });
  });

  it("does not report untrusted in a trusted workspace", async () => {
    const h = createHarness({ script });

    await h.send({ command: "refresh" });

    expect(h.lastState().untrusted).toBe(false);
  });

  it("does not react to Git changes by spawning anything", async () => {
    const h = createHarness({ trusted: false, roots: ["/work/a"], script });
    await h.send({ command: "refresh" });

    h.git.openRepository("/work/b");
    h.git.closeRepository("/work/a");
    await h.idle();

    expect(h.runner.invocations).toEqual([]);
    expect(h.lastState().untrusted).toBe(true);
  });

  it("loads the Tickets as soon as the workspace is trusted", async () => {
    const h = createHarness({ trusted: false, script });
    await h.send({ command: "refresh" });

    h.trust.grant();
    await h.idle();

    expect(h.runner.invocations).toHaveLength(1);
    expect(h.lastState()).toMatchObject({ untrusted: false, loading: false });
    expect(h.lastState().tickets).toHaveLength(2);
  });

  it("does not look for ti while untrusted", async () => {
    const h = createHarness({ trusted: false, executables: [], script });

    await h.send({ command: "refresh" });

    expect(h.lastState()).toMatchObject({ untrusted: true, binaryMissing: false });
  });

  it("opens the Workspace Trust manager on request", async () => {
    const h = createHarness({ trusted: false, script });

    await h.send({ command: "manageTrust" });

    expect(h.trustManagerOpened()).toBe(1);
  });
});
