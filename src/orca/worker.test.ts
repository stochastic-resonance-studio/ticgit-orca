// Run by `orca plugin test` (vitest with `orca/*` resolved to what this Orca ships; plain `pnpm test`
// skips it): loads the worker as Orca loads it and drives it with a real `ti` against this repository.
import { mockHost, mountWorker } from "orca/testing";
import { expect, it } from "vitest";
import * as worker from "./worker";

const repo = new URL("../..", import.meta.url).pathname.replace(/\/$/, "");

it("the panel's ready gets a state for the focused workspace's Root", async () => {
  const host = mockHost({
    results: {
      "workspace.readContext": { workspaceId: "w1", branch: "main", displayName: "ticgit-orca", terminals: [] },
      "workspace.list": {
        workspaces: [{ id: "w1", kind: "worktree", name: "ticgit-orca", path: repo, branch: "main", hostId: "local" }],
        truncated: false,
      },
    },
  });
  const w = await mountWorker(worker, { host, events: ["workspace.changed"] });
  await w.request("ticgit.in", { command: "ready" });
  const state = () =>
    w.posts.find((p) => p.event === "ticgit.out" && (p.payload as any).command === "state" && (p.payload as any).state?.roots?.length);
  const deadline = Date.now() + 15_000;
  while (!state() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  expect(state(), `no state with a Root was posted; logs: ${w.logs.join("\n")}`).toBeTruthy();
  expect(host.callsOf("statusBar.update").length, "the status bar was never updated").toBeGreaterThan(0);
}, 20_000);
