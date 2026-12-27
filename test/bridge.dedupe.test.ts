import { describe, expect, it } from "vitest";
import { attachBridge, type BridgeDeps } from "../src/host/bridge";
import type { WebviewPort } from "../src/host/webviewPort";
import { initialState, type TicgitState } from "../src/service/state";
import { createHarness } from "./support/harness";
import { ok, type Invocation } from "./support/fakeCommandRunner";

const ticket = (title: string) => ({ id: "a1", title, state: "new", status: "open" });

/** A loaded host whose `ti list` answers with the current `tickets`; posts so far are dropped. */
async function loaded(roots = ["/work/a"]) {
  const repo = { tickets: [ticket("one")] };
  const h = createHarness({ roots, script: (inv: Invocation) => ok(inv.args[0] === "list" ? JSON.stringify(repo.tickets) : "") });
  await h.start();
  h.posted.length = 0;
  return { h, repo };
}

const titles = (states: any[]) => states.map((s) => s.tickets.map((t: any) => t.title));
const lists = (h: ReturnType<typeof createHarness>) => h.runner.invocations.filter((i) => i.args[0] === "list").length;

describe("an unchanged state is not posted again (ticket ceb11b)", () => {
  it("posts one state across a `ready` followed by a refresh", async () => {
    const { h } = await loaded();

    await h.send({ command: "ready" });
    await h.send({ command: "refresh" });

    expect(titles(h.stateMessages())).toEqual([["one"]]);
    expect(lists(h)).toBe(3); // the reloads still ran
  });

  it("posts a changed ticket", async () => {
    const { h, repo } = await loaded();
    await h.send({ command: "ready" });

    repo.tickets = [ticket("two")];
    await h.send({ command: "refresh" });

    expect(titles(h.stateMessages())).toEqual([["one"], ["two"]]);
  });

  it("posts a changed root", async () => {
    const { h } = await loaded(["/work/a", "/work/b"]);
    await h.send({ command: "ready" });

    await h.send({ command: "setRoot", root: "/work/b" });

    expect(h.lastState()).toMatchObject({ activeRoot: "/work/b", tickets: [{ title: "one" }] });
  });

  it("posts changed settings, and the settings again on every `ready`", async () => {
    const { h } = await loaded();
    await h.send({ command: "ready" });
    await h.send({ command: "ready" });
    expect(h.configMessages()).toHaveLength(2);

    h.changeSettings({ blockedDragPolicy: "BLOCK" });

    expect(h.configMessages()).toHaveLength(3);
  });

  it("posts the current state on every `ready`, even when it equals the last one", async () => {
    const { h } = await loaded();

    await h.send({ command: "ready" });
    await h.send({ command: "ready" });

    expect(titles(h.stateMessages())).toEqual([["one"], ["one"]]);
  });

  it("posts the current state again on `resend`, then reloads", async () => {
    const { h, repo } = await loaded();
    await h.send({ command: "ready" });
    h.posted.length = 0;

    await h.send({ command: "resend" });
    expect(titles(h.stateMessages())).toEqual([["one"]]);
    expect(h.configMessages()).toEqual([]);

    repo.tickets = [ticket("two")];
    await h.send({ command: "resend" });
    expect(titles(h.stateMessages())).toEqual([["one"], ["one"], ["two"]]);
  });

  it("remembers the last state per page", async () => {
    const { h } = await loaded();
    await h.send({ command: "ready" });
    const tab = h.openPort();

    await tab.send({ command: "ready" });

    expect(tab.stateMessages()).toHaveLength(1);
    expect(h.stateMessages()).toHaveLength(1);
  });

  it("posts a changed state only to the pages still open", async () => {
    const { h, repo } = await loaded();
    await h.send({ command: "ready" });
    const tab = h.openPort();
    await tab.send({ command: "ready" });
    tab.detach();

    repo.tickets = [ticket("two")];
    await h.send({ command: "refresh" });

    expect(titles(tab.stateMessages())).toEqual([["one"]]);
    expect(titles(h.stateMessages())).toEqual([["one"], ["two"]]);
  });

  it("still posts the open drawer's detail after an unchanged reload", async () => {
    const { h } = await loaded();
    await h.send({ command: "ready" });
    await h.send({ command: "show", id: "a1" });
    h.posted.length = 0;

    await h.send({ command: "refresh" });

    expect(h.posted.map((m) => m.command)).toEqual(["detail"]);
  });
});

describe("a state that did not reach the page is posted again (ticket ceb11b)", () => {
  /** The bridge over a port whose replies the test decides, and a service the test publishes from. */
  function bridge() {
    const replies: Array<Promise<boolean>> = [];
    const posted: any[] = [];
    let state: TicgitState = initialState;
    let publish = () => {};
    const port: WebviewPort = {
      postMessage: (m) => {
        posted.push(m);
        return replies.shift() ?? Promise.resolve(true);
      },
      onDidReceiveMessage: () => ({ dispose() {} }),
    };
    const service = {
      get state() {
        return state;
      },
      onDidChange: (l: () => void) => ((publish = l), { dispose() {} }),
    };
    const env = { config: { ui: () => ({}), onDidChange: () => ({ dispose() {} }) } };
    attachBridge(port, { service, env, onWork: () => {} } as unknown as BridgeDeps);
    return {
      replies,
      errors: () => posted.filter((m) => m.command === "state").map((m) => m.state.error),
      async push(error: string) {
        state = { ...state, error };
        publish();
        await Promise.resolve().then(() => {});
      },
    };
  }

  it("posts it on the next push when the port returned false", async () => {
    const b = bridge();
    b.replies.push(Promise.resolve(false));

    await b.push("x");
    await b.push("x");
    await b.push("x");

    expect(b.errors()).toEqual(["x", "x"]);
  });

  it("posts it again when the same state was pushed while the failing post was in flight", async () => {
    const b = bridge();
    let fail = (_ok: boolean) => {};
    b.replies.push(new Promise((resolve) => (fail = resolve)));

    await b.push("x");
    await b.push("x");
    expect(b.errors()).toEqual(["x"]);
    fail(false);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(b.errors()).toEqual(["x", "x"]);
  });

  it("keeps a newer posted state when an older post fails late", async () => {
    const b = bridge();
    let failOld = (_ok: boolean) => {};
    b.replies.push(new Promise((resolve) => (failOld = resolve)));

    await b.push("old");
    await b.push("new");
    failOld(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await b.push("new");

    expect(b.errors()).toEqual(["old", "new"]);
  });
});
