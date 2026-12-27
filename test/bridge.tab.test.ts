import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness } from "./support/harness";
import { ok } from "./support/fakeCommandRunner";
import type { Invocation, Reply } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const showJson = readFileSync(new URL("./fixtures/show.json", import.meta.url), "utf8");
const ID = "a1b2c3d4-0000-4000-8000-000000000001";

const script = (inv: Invocation): Reply => (inv.args[0] === "show" ? ok(showJson) : ok(listJson));
const tickets = (state: any) => state.tickets.map((t: any) => t.id);
const details = (posted: any[]) => posted.filter((m) => m.command === "detail");

describe("the sidebar and the editor tab share one host (SPEC-1 Placement, ticket bb9d10)", () => {
  it("pushes the same state to both pages", async () => {
    const h = createHarness({ root: "/work/repo", script });
    const tab = h.openPort();

    await h.send({ command: "ready" });
    await tab.send({ command: "ready" });

    expect(h.lastState().tickets.length).toBeGreaterThan(0);
    expect(tab.stateMessages().at(-1)).toEqual(h.lastState());
  });

  it("delivers a state change caused by one page to both", async () => {
    let list = listJson;
    const h = createHarness({ root: "/work/repo", script: () => ok(list) });
    const tab = h.openPort();
    await h.send({ command: "ready" });
    await tab.send({ command: "ready" });
    const before = { side: h.stateMessages().length, tab: tab.stateMessages().length };

    list = JSON.stringify(JSON.parse(listJson).slice(0, 1));
    await tab.send({ command: "refresh" });

    expect(h.stateMessages().length).toBeGreaterThan(before.side);
    expect(tab.stateMessages().length).toBeGreaterThan(before.tab);
    expect(tickets(h.lastState())).toEqual([ID]);
    expect(tickets(tab.stateMessages().at(-1))).toEqual(tickets(h.lastState()));
  });

  it("boots a page with the settings and state, without re-sending the config to the other", async () => {
    const h = createHarness({ root: "/work/repo", script, settings: { defaultView: "board" } });
    await h.send({ command: "ready" });
    const sidebarConfigs = h.configMessages().length;
    const tab = h.openPort();

    await tab.send({ command: "ready" });

    expect(tab.configMessages()).toEqual([expect.objectContaining({ defaultView: "board" })]);
    expect(h.configMessages()).toHaveLength(sidebarConfigs);
  });

  it("pushes a settings change to both pages", async () => {
    const h = createHarness({ root: "/work/repo", script });
    const tab = h.openPort();
    await h.send({ command: "ready" });
    await tab.send({ command: "ready" });

    h.changeSettings({ defaultView: "board" });

    expect(h.configMessages().at(-1)).toMatchObject({ defaultView: "board" });
    expect(tab.configMessages().at(-1)).toMatchObject({ defaultView: "board" });
  });

  it("runs the messages of either page, each answered with a detail for the page that asked", async () => {
    const h = createHarness({ root: "/work/repo", script });
    const tab = h.openPort();

    await tab.send({ command: "show", id: ID });
    expect(details(tab.posted)).toHaveLength(1);
    expect(details(h.posted)).toHaveLength(0);

    await h.send({ command: "show", id: ID });
    expect(details(h.posted)).toHaveLength(1);
  });

  it("runs a write from the tab through ti", async () => {
    const h = createHarness({ root: "/work/repo", script });
    const tab = h.openPort();

    await tab.send({ command: "setState", id: ID, value: "review" });

    expect(h.runner.invocations.map((i) => i.args)).toContainEqual(["state", "review", "--ticket", ID]);
  });

  it("keeps each page's open drawer refreshing independently", async () => {
    const h = createHarness({ root: "/work/repo", script });
    const tab = h.openPort();
    await tab.send({ command: "show", id: ID });

    await h.send({ command: "refresh" });

    expect(details(tab.posted)).toHaveLength(2);
    expect(details(h.posted)).toHaveLength(0);
  });

  it("refreshes when either page becomes visible again", async () => {
    const h = createHarness({ root: "/work/repo", script });
    const tab = h.openPort();
    await h.send({ command: "ready" });
    const lists = () => h.runner.invocations.filter((i) => i.args[0] === "list").length;
    const before = lists();

    await tab.setVisible(true);

    expect(lists()).toBe(before + 1);
  });

  it("asks both pages to open the create form", async () => {
    const h = createHarness({ root: "/work/repo", script });
    const tab = h.openPort();

    await h.command("newTicket");

    expect(h.posted).toContainEqual({ command: "newTicket" });
    expect(tab.posted).toContainEqual({ command: "newTicket" });
  });

  it("Reload View rebuilds every attached page", async () => {
    const h = createHarness({ root: "/work/repo", script });
    const tab = h.openPort();

    await h.command("reloadView");

    expect(h.reloads()).toBe(1);
    expect(tab.reloads()).toBe(1);
  });

  describe("closing the tab", () => {
    it("stops pushing state and config to it, while the sidebar keeps receiving", async () => {
      const h = createHarness({ root: "/work/repo", script });
      const tab = h.openPort();
      await h.send({ command: "ready" });
      await tab.send({ command: "ready" });
      const posted = tab.posted.length;
      const sidebar = h.posted.length;

      tab.detach();
      h.changeSettings({ defaultView: "board" });
      await h.send({ command: "refresh" });

      expect(tab.posted).toHaveLength(posted);
      expect(h.posted.length).toBeGreaterThan(sidebar);
    });

    it("stops reacting to its messages and to its visibility", async () => {
      const h = createHarness({ root: "/work/repo", script });
      const tab = h.openPort();
      await h.send({ command: "ready" });
      tab.detach();
      const calls = h.runner.all.length;

      await tab.send({ command: "setState", id: ID, value: "review" });
      await tab.setVisible(true);

      expect(h.runner.all).toHaveLength(calls);
    });

    it("posts nothing to it from a drawer fetch still in flight", async () => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      const slow = (inv: Invocation) => (inv.args[0] === "show" ? held.then(() => ok(showJson)) : ok(listJson));
      const h = createHarness({ root: "/work/repo", script: slow });
      const tab = h.openPort();
      const shown = tab.send({ command: "show", id: ID });

      tab.detach();
      release();
      await shown;

      expect(details(tab.posted)).toEqual([]);
    });

    it("no longer receives New Ticket or Reload View commands", async () => {
      const h = createHarness({ root: "/work/repo", script });
      const tab = h.openPort();
      tab.detach();

      await h.command("newTicket");
      await h.command("reloadView");

      expect(tab.posted).toEqual([]);
      expect(tab.reloads()).toBe(0);
    });

    it("leaves the sidebar working, and a new tab attaches cleanly", async () => {
      const h = createHarness({ root: "/work/repo", script });
      h.openPort().detach();
      await h.send({ command: "ready" });
      const again = h.openPort();

      await again.send({ command: "ready" });

      expect(tickets(again.stateMessages().at(-1))).toEqual(tickets(h.lastState()));
    });
  });
});
