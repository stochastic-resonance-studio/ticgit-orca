import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");

describe("refresh through the webview bridge", () => {
  it("runs `ti list` in the root and posts the parsed tickets as a state message", async () => {
    const h = createHarness({ root: "/work/repo", script: () => ok(listJson) });

    await h.send({ command: "refresh" });

    expect(h.runner.invocations).toEqual([
      { exe: DEFAULT_TI, args: ["list", "--all", "--subissues", "--json"], cwd: "/work/repo" },
    ]);
    const state = h.lastState();
    expect(state.loading).toBe(false);
    expect(state.error).toBe("");
    expect(state.activeRoot).toBe("/work/repo");
    expect(state.tickets.map((t: any) => t.title)).toEqual(["Fix crash on startup", "Add docs"]);
    expect(state.tickets[0]).toMatchObject({
      id: "a1b2c3d4-0000-4000-8000-000000000001",
      state: "in-progress",
      status: "open",
      assigned: "you@example.com",
      points: "3",
      priority: "2",
      milestone: "v1.0",
      tags: ["bug", "cli"],
      createdAt: "2026-09-20T10:00:00Z",
      createdBy: "you@example.com",
    });
    expect(state.tickets[1]).toMatchObject({
      description: "",
      comments: [{ author: "you@example.com", text: "done" }],
    });
  });

  it("delivers the initial state by message when the page announces it is ready", async () => {
    const h = createHarness({ script: () => ok(listJson) });

    await h.send({ command: "ready" });

    expect(h.runner.invocations).toHaveLength(1);
    expect(h.lastState().tickets).toHaveLength(2);
  });

  it("shows a loading state before the list arrives", async () => {
    const h = createHarness({ script: () => ok(listJson) });

    await h.send({ command: "refresh" });

    expect(h.stateMessages().map((s) => s.loading)).toEqual([true, false]);
  });

  it("reports the open count from Status, not from State", async () => {
    const tickets = [
      { id: "1", title: "a", state: "in-progress", status: "open" },
      { id: "2", title: "b", state: "in-progress", status: "closed" },
      { id: "3", title: "c", state: "resolved", status: "open" },
    ];
    const h = createHarness({ script: () => ok(JSON.stringify(tickets)) });

    await h.send({ command: "refresh" });

    expect(h.lastState().openCount).toBe(2);
    expect(h.lastState().tickets.map((t: any) => t.status)).toEqual(["open", "closed", "open"]);
  });

  it("falls back to unknown Status when ti does not report one", async () => {
    const tickets = [
      { id: "1", title: "old ti", state: "new" },
      { id: "2", title: "odd", state: "new", status: "weird" },
      { id: "3", title: "null", state: "new", status: null },
    ];
    const h = createHarness({ script: () => ok(JSON.stringify(tickets)) });

    await h.send({ command: "refresh" });

    expect(h.lastState().tickets.map((t: any) => t.status)).toEqual(["unknown", "unknown", "unknown"]);
    expect(h.lastState().openCount).toBe(0);
  });

  it("posts the failure text when ti exits nonzero", async () => {
    const h = createHarness({ script: () => fail("fatal: not a ticgit repo") });

    await h.send({ command: "refresh" });

    expect(h.lastState()).toMatchObject({ loading: false, error: "fatal: not a ticgit repo", tickets: [] });
    expect(h.lastState().binaryMissing).toBe(false);
  });

  it("flags a missing binary when ti cannot be spawned", async () => {
    const h = createHarness({
      script: () => Object.assign(new Error("spawn ti ENOENT"), { code: "ENOENT" }),
    });

    await h.send({ command: "refresh" });

    expect(h.lastState().binaryMissing).toBe(true);
  });

  it("runs nothing when there is no Root", async () => {
    const h = createHarness({ root: null, script: () => ok("[]") });

    await h.send({ command: "refresh" });

    expect(h.runner.invocations).toEqual([]);
    expect(h.lastState()).toMatchObject({ activeRoot: "", roots: [], tickets: [] });
  });

  it("ignores messages it does not know", async () => {
    const h = createHarness({ script: () => ok("[]") });

    await h.send({ command: "nope" });
    await h.send("garbage");
    await h.send(null);

    expect(h.runner.invocations).toEqual([]);
  });
});
