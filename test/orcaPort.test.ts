import { describe, expect, it } from "vitest";
import type { OrcaWorkerApi } from "orca/worker";
import { createPanelPort } from "../src/orca/orcaHostEnv";

/** The slice of the worker API the panel port uses: handlers in, posts out. */
function fakeOrca() {
  const handlers = new Map<string, (input: unknown) => unknown>();
  const posts: { event: string; payload: any }[] = [];
  const orca = {
    panels: {
      handle: (name: string, h: (input: unknown) => unknown) => void handlers.set(name, h),
      post: (event: string, payload: unknown) => void posts.push({ event, payload }),
    },
    log: () => {},
  } as unknown as OrcaWorkerApi;
  return { orca, posts, request: (name: string, input: unknown) => handlers.get(name)!(input) };
}

/** Reassembles posts the way media/orca-bridge.js does. */
function delivered(posts: { event: string; payload: any }[]): unknown[] {
  const out: unknown[] = [];
  const parts: Record<number, string[]> = {};
  for (const { event, payload } of posts) {
    if (event === "ticgit.out") out.push(payload);
    else {
      (parts[payload.id] ??= [])[payload.i] = payload.part;
      if (parts[payload.id]!.filter((p) => p !== undefined).length === payload.n) out.push(JSON.parse(parts[payload.id]!.join("")));
    }
  }
  return out;
}

describe("Orca panel port", () => {
  it("queues page messages until the host listens, so the first ready is not lost", () => {
    const f = fakeOrca();
    const { port } = createPanelPort(f.orca);
    f.request("ticgit.in", { command: "ready" });
    const got: unknown[] = [];
    port.onDidReceiveMessage((m) => got.push(m));
    f.request("ticgit.in", { command: "focus" });
    expect(got).toEqual([{ command: "ready" }, { command: "focus" }]);
  });

  it("splits a message too big for one Orca post and the page reassembles it", async () => {
    const f = fakeOrca();
    const { port } = createPanelPort(f.orca);
    const small = { command: "goto", id: "abc" };
    const big = { command: "state", state: { tickets: Array.from({ length: 5000 }, (_, i) => ({ id: i, title: "è".repeat(40) })) } };
    await port.postMessage(small);
    await port.postMessage(big);
    expect(f.posts.filter((p) => p.event === "ticgit.chunk").length).toBeGreaterThan(1);
    for (const p of f.posts) expect(Buffer.byteLength(JSON.stringify(p.payload))).toBeLessThan(256 * 1024);
    expect(delivered(f.posts)).toEqual([small, big]);
  });

  it("asks the page to confirm and resolves with its answer; a reloaded page cancels", async () => {
    const f = fakeOrca();
    const panel = createPanelPort(f.orca);
    const first = panel.confirm("Delete it?", "Delete");
    const ask = f.posts.at(-1)!.payload;
    expect(ask).toMatchObject({ command: "__confirm", message: "Delete it?", acceptLabel: "Delete" });
    f.request("ticgit.confirmed", { id: ask.id, yes: true });
    await expect(first).resolves.toBe(true);

    const second = panel.confirm("Move anyway?", "Move anyway");
    f.request("ticgit.in", { command: "ready" });
    await expect(second).resolves.toBe(false);
  });
});
