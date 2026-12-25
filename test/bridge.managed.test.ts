import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { unmanaged, type MarkerReading } from "../src/cli/managedMarker";
import { createHarness, type HarnessOptions } from "./support/harness";
import { ok, type Invocation } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const ID = "a1b2c3d4-0000-4000-8000-000000000001";
const REFUSED = { level: "warning", message: "TicGit: Use planner.", buttons: [] };

const managed = (allow: string[] = []): MarkerReading => ({ managed: { by: "planner", message: "Use planner.", allow, url: null }, problem: null });
const script = (inv: Invocation) => ok(inv.args[0] === "list" ? listJson : "");
const harness = (reading: MarkerReading, opts: Partial<HarnessOptions> = {}) => createHarness({ script, marker: () => reading, ...opts });
/** Every `ti` command run that is not the reload's. */
const writes = (h: ReturnType<typeof createHarness>) =>
  h.runner.invocations.filter((i) => i.exe.endsWith("/ti") && !["list", "show", "views"].includes(i.args[0]!)).map((i) => i.args[0]);

describe("a Managed Root (ticket 665659)", () => {
  it("refuses a drag before running ti, says why once, and reloads so the card goes back", async () => {
    const h = harness(managed(["comment", "tag"]));

    await h.send({ command: "setState", id: ID, value: "review" });

    expect(writes(h)).toEqual([]);
    expect(h.notifications()).toEqual([REFUSED]);
    expect(h.runner.invocations.filter((i) => i.args[0] === "list")).toHaveLength(1);
    expect(h.lastState().tickets.length).toBeGreaterThan(0);
  });

  it.each([
    { command: "close", id: ID },
    { command: "checkout", id: ID },
    { command: "setParent", id: ID, parent: null },
    { command: "create", title: "New one", tags: [] },
    { command: "editBatch", id: ID, state: "review" },
    { command: "sync" },
    { command: "next" },
  ])("refuses $command", async (msg) => {
    const h = harness(managed(["comment", "tag"]));

    await h.send(msg);

    expect(writes(h)).toEqual([]);
    expect(h.notifications()).toEqual([REFUSED]);
  });

  it("runs what the marker allows", async () => {
    const h = harness(managed(["comment", "state"]));

    await h.send({ command: "comment", id: ID, value: "a note" });
    await h.send({ command: "setState", id: ID, value: "review" });

    expect(writes(h)).toEqual(["comment", "state"]);
    expect(h.notifications()).toEqual([]);
  });

  it("does not ask to confirm what it refuses, and still asks for what it allows", async () => {
    const refusing = harness(managed(), { confirmAnswer: true });
    await refusing.send({ command: "deleteTicket", id: ID });
    await refusing.send({ command: "setState", id: ID, value: "review", confirm: "Blocked, move anyway?" });
    expect(refusing.confirmations()).toEqual([]);
    expect(writes(refusing)).toEqual([]);
    expect(refusing.notifications()).toEqual([REFUSED, REFUSED]);

    const allowing = harness(managed(["delete"]), { confirmAnswer: true });
    await allowing.send({ command: "deleteTicket", id: ID });
    expect(allowing.confirmations()).toHaveLength(1);
    expect(writes(allowing)).toEqual(["delete"]);
  });

  it("answers a refused panel write with the message", async () => {
    const h = harness(managed());

    await h.send({ command: "writeupPromote", id: "w1" });

    expect(writes(h)).toEqual([]);
    expect(h.posted.find((m) => m.command === "writeupText")?.error).toBe("Use planner.");
  });

  it("tells the page who manages the Root, and stops once the marker is gone", async () => {
    let reading = managed();
    const h = createHarness({ script, marker: () => reading });
    await h.start();
    expect(h.lastState().managedBy).toBe("planner");

    reading = unmanaged;
    await h.send({ command: "refresh" });
    expect(h.lastState().managedBy).toBe("");
    await h.send({ command: "setState", id: ID, value: "review" });
    expect(writes(h)).toEqual(["state"]);
  });

  it("does not carry one Root's manager over to another", async () => {
    const h = createHarness({ script, roots: ["/a", "/b"], marker: (root) => (root === "/a" ? managed() : unmanaged) });
    await h.start();
    const before = h.stateMessages().length;

    await h.send({ command: "setRoot", root: "/b" });

    expect(h.stateMessages().slice(before).map((s) => s.managedBy)).not.toContain("planner");
  });

  it("reports an unusable marker once and treats the Root as ordinary", async () => {
    const h = harness({ managed: null, problem: "it is not valid JSON" });

    await h.start();
    await h.send({ command: "refresh" });
    await h.send({ command: "setState", id: ID, value: "review" });

    expect(h.notifications().map((n) => n.message)).toEqual([
      "TicGit: .ticgit-ui.json is ignored. This repository is treated as not managed: it is not valid JSON.",
    ]);
    expect(writes(h)).toEqual(["state"]);
  });
});
