import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { ok } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const listArgs = ["list", "--all", "--subissues", "--json"];
const script = () => ok(listJson);

describe("Roots from the Git API through the webview bridge", () => {
  it("posts every Root and loads the first as the active one", async () => {
    const h = createHarness({ roots: ["/work/a", "/work/b"], script });

    await h.send({ command: "refresh" });

    expect(h.lastState()).toMatchObject({ roots: ["/work/a", "/work/b"], activeRoot: "/work/a" });
    expect(h.runner.invocations).toEqual([{ exe: DEFAULT_TI, args: listArgs, cwd: "/work/a" }]);
  });

  it("switches Root on setRoot and reloads that Root's Tickets", async () => {
    const h = createHarness({ roots: ["/work/a", "/work/b"], script });
    await h.send({ command: "refresh" });

    await h.send({ command: "setRoot", root: "/work/b" });

    expect(h.runner.invocations.at(-1)).toEqual({ exe: DEFAULT_TI, args: listArgs, cwd: "/work/b" });
    expect(h.lastState()).toMatchObject({ activeRoot: "/work/b", loading: false });
    expect(h.lastState().tickets).toHaveLength(2);
  });

  it("clears the previous Root's Tickets while the new Root loads", async () => {
    const h = createHarness({ roots: ["/work/a", "/work/b"], script });
    await h.send({ command: "refresh" });
    h.posted.length = 0;

    await h.send({ command: "setRoot", root: "/work/b" });

    expect(h.stateMessages().map((s) => [s.activeRoot, s.loading, s.tickets.length])).toEqual([
      ["/work/b", true, 0],
      ["/work/b", false, 2],
    ]);
  });

  it("ignores setRoot for a path that is not a Root", async () => {
    const h = createHarness({ roots: ["/work/a", "/work/b"], script });
    await h.send({ command: "refresh" });
    const before = h.runner.invocations.length;

    await h.send({ command: "setRoot", root: "/elsewhere" });
    await h.send({ command: "setRoot" });

    expect(h.runner.invocations).toHaveLength(before);
    expect(h.lastState().activeRoot).toBe("/work/a");
  });

  it("keeps the selected Root across a refresh", async () => {
    const h = createHarness({ roots: ["/work/a", "/work/b"], script });
    await h.send({ command: "setRoot", root: "/work/b" });

    await h.send({ command: "refresh" });

    expect(h.runner.invocations.at(-1)?.cwd).toBe("/work/b");
  });

  it("adds a Root when a repository opens, without reloading the active Root", async () => {
    const h = createHarness({ roots: ["/work/a"], script });
    await h.send({ command: "refresh" });
    const before = h.runner.invocations.length;

    h.git.openRepository("/work/b");
    await h.idle();

    expect(h.lastState()).toMatchObject({ roots: ["/work/a", "/work/b"], activeRoot: "/work/a" });
    expect(h.runner.invocations).toHaveLength(before);
  });

  it("removes a Root when its repository closes", async () => {
    const h = createHarness({ roots: ["/work/a", "/work/b"], script });
    await h.send({ command: "refresh" });

    h.git.closeRepository("/work/b");
    await h.idle();

    expect(h.lastState()).toMatchObject({ roots: ["/work/a"], activeRoot: "/work/a" });
  });

  it("falls back to another Root and loads it when the active Root closes", async () => {
    const h = createHarness({ roots: ["/work/a", "/work/b"], script });
    await h.send({ command: "refresh" });

    h.git.closeRepository("/work/a");
    await h.idle();

    expect(h.runner.invocations.at(-1)).toEqual({ exe: DEFAULT_TI, args: listArgs, cwd: "/work/b" });
    expect(h.lastState()).toMatchObject({ roots: ["/work/b"], activeRoot: "/work/b" });
  });

  it("empties the view when the last Root closes", async () => {
    const h = createHarness({ roots: ["/work/a"], script });
    await h.send({ command: "refresh" });

    h.git.closeRepository("/work/a");
    await h.idle();

    expect(h.lastState()).toMatchObject({ roots: [], activeRoot: "", gitDisabled: false });
  });

  it("loads the first Root that appears after the view was empty", async () => {
    const h = createHarness({ roots: [], script });
    await h.send({ command: "refresh" });

    h.git.openRepository("/work/new");
    await h.idle();

    expect(h.runner.invocations).toEqual([{ exe: DEFAULT_TI, args: listArgs, cwd: "/work/new" }]);
    expect(h.lastState()).toMatchObject({ roots: ["/work/new"], activeRoot: "/work/new" });
  });
});

describe("Git disabled (ADR-0002: no fallback scan)", () => {
  it("posts the Git-disabled state and runs nothing", async () => {
    const h = createHarness({ roots: ["/work/a"], gitEnabled: false, script });

    await h.send({ command: "refresh" });

    expect(h.runner.invocations).toEqual([]);
    expect(h.lastState()).toMatchObject({ gitDisabled: true, roots: [], activeRoot: "", tickets: [] });
  });

  it("does not report Git as disabled while it is enabled", async () => {
    const h = createHarness({ script });

    await h.send({ command: "refresh" });

    expect(h.lastState().gitDisabled).toBe(false);
  });

  it("opens the git.enabled setting on request", async () => {
    const h = createHarness({ gitEnabled: false, script });

    await h.send({ command: "openGitSetting" });

    expect(h.openedSettings).toEqual(["git.enabled"]);
  });

  it("reacts live when Git is disabled and enabled again", async () => {
    const h = createHarness({ roots: ["/work/a"], script });
    await h.send({ command: "refresh" });

    h.git.setEnabled(false);
    await h.idle();
    expect(h.lastState()).toMatchObject({ gitDisabled: true, roots: [] });

    h.git.setEnabled(true);
    await h.idle();
    expect(h.lastState()).toMatchObject({ gitDisabled: false, roots: ["/work/a"], activeRoot: "/work/a" });
    expect(h.lastState().tickets).toHaveLength(2);
  });
});
