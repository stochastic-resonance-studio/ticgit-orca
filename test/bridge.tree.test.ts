import { describe, expect, it } from "vitest";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { ok } from "./support/fakeCommandRunner";
import type { Invocation } from "./support/fakeCommandRunner";

const EPIC = "e0000000-0000-4000-8000-000000000001";
const DONE = "e0000000-0000-4000-8000-000000000002";
const OPEN = "e0000000-0000-4000-8000-000000000003";
const LOOSE = "e0000000-0000-4000-8000-000000000004";

const raw = (id: string, extra: Record<string, unknown>) => ({
  id,
  title: `Ticket ${id.slice(-1)}`,
  description: null,
  status: "open",
  state: "new",
  assigned: null,
  priority: null,
  points: null,
  milestone: null,
  parent: null,
  children: [],
  depends_on: [],
  blocks: [],
  tags: [],
  comments: [],
  created_at: "2026-09-20T10:00:00Z",
  created_by: "you@example.com",
  ...extra,
});

// An epic with two sub-issues (one already resolved), the open one depending on
// a loose ticket that in turn blocks it.
const tickets = [
  raw(EPIC, { children: [DONE, OPEN] }),
  raw(DONE, { parent: EPIC, status: "closed", state: "resolved" }),
  raw(OPEN, { parent: EPIC, depends_on: [LOOSE] }),
  raw(LOOSE, { blocks: [OPEN] }),
];

const script = (inv: Invocation) => ok(inv.args[0] === "show" ? JSON.stringify(tickets[2]) : JSON.stringify(tickets));

// The page draws the sub-issue tree, progress badges and blocked lock from these
// relationship fields alone, so they must reach it intact.
describe("sub-issue tree data through the webview bridge (ticket 426615)", () => {
  it("loads sub-issues and closed tickets too, so a badge counts the full child set", async () => {
    const h = createHarness({ root: "/work/repo", script });

    await h.send({ command: "ready" });

    expect(h.runner.invocations).toEqual([
      { exe: DEFAULT_TI, args: ["list", "--all", "--subissues", "--json"], cwd: "/work/repo" },
    ]);
  });

  it("posts parent, children, dependsOn and blocks for every ticket, closed children included", async () => {
    const h = createHarness({ script });

    await h.send({ command: "ready" });

    const byId = Object.fromEntries(h.lastState().tickets.map((t: any) => [t.id, t]));
    expect(byId[EPIC]).toMatchObject({ parent: "", children: [DONE, OPEN], dependsOn: [], blocks: [] });
    expect(byId[DONE]).toMatchObject({ parent: EPIC, status: "closed", state: "resolved", children: [] });
    expect(byId[OPEN]).toMatchObject({ parent: EPIC, children: [], dependsOn: [LOOSE], blocks: [] });
    expect(byId[LOOSE]).toMatchObject({ parent: "", dependsOn: [], blocks: [OPEN] });
  });

  it("posts the same relationships in the drawer's detail message", async () => {
    const h = createHarness({ script });

    await h.send({ command: "show", id: OPEN });

    const detail = h.posted.find((m) => m.command === "detail");
    expect(detail.ticket).toMatchObject({ id: OPEN, parent: EPIC, dependsOn: [LOOSE], blocks: [], children: [] });
  });
});
