import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok } from "./support/fakeCommandRunner";
import type { Invocation } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const showJson = readFileSync(new URL("./fixtures/show.json", import.meta.url), "utf8");
const ID = "a1b2c3d4-0000-4000-8000-000000000001";
const OTHER = "a1b2c3d4-0000-4000-8000-000000000002";

/** ti answering `list` and `show`; `shown` lets a test change what `show` reports. */
function tiScript(shown: { json: string } = { json: showJson }) {
  return (inv: Invocation) => (inv.args[0] === "show" ? ok(shown.json) : ok(listJson));
}

const shows = (h: ReturnType<typeof createHarness>) => h.runner.invocations.filter((i) => i.args[0] === "show");
const details = (h: ReturnType<typeof createHarness>) => h.posted.filter((m) => m.command === "detail");

describe("ticket detail drawer through the webview bridge", () => {
  it("runs `ti show` in the root and posts the ticket as a detail message", async () => {
    const h = createHarness({ root: "/work/repo", script: tiScript() });

    await h.send({ command: "show", id: ID });

    expect(h.runner.invocations).toEqual([
      { exe: DEFAULT_TI, args: ["show", ID, "--json"], cwd: "/work/repo" },
    ]);
    expect(details(h)).toHaveLength(1);
    expect(details(h)[0].ticket).toMatchObject({
      id: ID,
      title: "Fix crash on startup",
      description: "App crashes when config is missing.",
      state: "in-progress",
      status: "open",
      assigned: "you@example.com",
      points: "3",
      priority: "2",
      milestone: "v1.0",
      tags: ["bug", "cli"],
      comments: [{ author: "me@example.com", text: "looking into it" }],
      createdAt: "2026-09-20T10:00:00Z",
      createdBy: "you@example.com",
    });
  });

  it("refreshes the open drawer when the shown ticket changes underneath", async () => {
    const shown = { json: showJson };
    const h = createHarness({ script: tiScript(shown) });
    await h.send({ command: "show", id: ID });

    shown.json = JSON.stringify({ ...JSON.parse(showJson), state: "review", title: "Fix crash (renamed)" });
    await h.send({ command: "refresh" });

    expect(shows(h)).toHaveLength(2);
    expect(details(h)).toHaveLength(2);
    expect(details(h).at(-1).ticket).toMatchObject({ id: ID, state: "review", title: "Fix crash (renamed)" });
  });

  it("re-fetches once per reload, not once per intermediate state", async () => {
    const h = createHarness({ script: tiScript() });
    await h.send({ command: "show", id: ID });

    await h.send({ command: "refresh" });

    expect(shows(h)).toHaveLength(2);
  });

  it("stops re-fetching once the drawer is closed", async () => {
    const h = createHarness({ script: tiScript() });
    await h.send({ command: "show", id: ID });

    await h.send({ command: "closeDetail" });
    await h.send({ command: "refresh" });

    expect(shows(h)).toHaveLength(1);
    expect(details(h)).toHaveLength(1);
  });

  it("follows the most recently shown ticket", async () => {
    const h = createHarness({ script: tiScript() });
    await h.send({ command: "show", id: ID });
    await h.send({ command: "show", id: OTHER });

    await h.send({ command: "refresh" });

    expect(shows(h).map((i) => i.args[1])).toEqual([ID, OTHER, OTHER]);
  });

  it("posts an empty detail when ti cannot show the ticket", async () => {
    const h = createHarness({ script: (inv) => (inv.args[0] === "show" ? fail("no such ticket") : ok(listJson)) });

    await h.send({ command: "show", id: ID });

    expect(details(h)).toEqual([{ command: "detail", ticket: null }]);
  });

  it("does not spawn ti for a show without an id", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "show" });
    await h.send({ command: "show", id: 7 });
    await h.send({ command: "show", id: "" });

    expect(h.runner.invocations).toEqual([]);
    expect(details(h)).toEqual([]);
  });

  it("spawns nothing while the workspace is untrusted", async () => {
    const h = createHarness({ trusted: false, script: tiScript() });

    await h.send({ command: "show", id: ID });

    expect(h.runner.invocations).toEqual([]);
  });

  it("spawns nothing when there is no Root", async () => {
    const h = createHarness({ root: null, script: tiScript() });

    await h.send({ command: "show", id: ID });

    expect(h.runner.invocations).toEqual([]);
  });

  it("drops the drawer when another Root becomes active", async () => {
    const h = createHarness({ roots: ["/a", "/b"], script: tiScript() });
    await h.send({ command: "refresh" });
    await h.send({ command: "show", id: ID });

    await h.send({ command: "setRoot", root: "/b" });
    await h.send({ command: "refresh" });

    expect(shows(h).map((i) => i.cwd)).toEqual(["/a"]);
  });
});
