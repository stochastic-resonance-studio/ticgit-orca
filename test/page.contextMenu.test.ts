import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The page is one IIFE with no exports and the repo has no jsdom; the ticket-actions block sits
// between two marker comments and is evaluated with stubbed collaborators (ticket `47315b`,
// stories 7-21 of spec `82b07e`).
const js = readFileSync(new URL("../media/ticgit.js", import.meta.url), "utf8");
const block = js.split("// --- ticket-actions:begin ---")[1]?.split("// --- ticket-actions:end ---")[0] ?? "";

interface Action {
  group: string;
  label: string;
  icon: string;
  run: () => void;
}
interface Api {
  ticketActions: (t: object, anchor: unknown) => Action[];
  renderActionMenu: (actions: Action[]) => { className: string; innerHTML: string; clicks: (() => void)[] };
  kebabMenu: (anchor: unknown, t: object) => void;
  contextMenu: (e: FakeEvent, t: object) => void;
  bindContextMenu: (node: FakeNode, id: string) => void;
}
interface FakeNode {
  addEventListener: (type: string, fn: (e: FakeEvent) => void) => void;
}
interface FakeEvent {
  clientX: number;
  clientY: number;
  currentTarget: { focus: () => void; getBoundingClientRect: () => { left: number; bottom: number } };
  prevented: number;
  preventDefault(): void;
}

const focused: string[] = [];
const fakeEvent = (clientX = 40, clientY = 60): FakeEvent => ({
  clientX,
  clientY,
  currentTarget: { focus: () => focused.push("row"), getBoundingClientRect: () => ({ left: 100, bottom: 130 }) },
  prevented: 0,
  preventDefault() {
    this.prevented++;
  },
});

function load(tickets: object[] = []) {
  const posted: Record<string, unknown>[] = [];
  const calls: string[] = [];
  const placed: { pop: unknown; anchor: unknown }[] = [];
  const state = { tickets, selectedId: "sel" };
  const document = {
    querySelector: () => null,
    createElement() {
      const pop = {
        className: "",
        innerHTML: "",
        clicks: [] as (() => void)[],
        querySelectorAll: () => {
          // One fake button per `data-i` in the markup, each wired through addEventListener.
          const n = [...pop.innerHTML.matchAll(/data-i="(\d+)"/g)].length;
          return Array.from({ length: n }, (_, i) => ({
            getAttribute: () => String(i),
            addEventListener: (_t: string, fn: (e: { stopPropagation: () => void }) => void) => {
              pop.clicks[i] = () => fn({ stopPropagation: () => {} });
            },
          }));
        },
      };
      return pop;
    },
  };
  const api = new Function(
    "esc", "ic", "post", "togglePop", "closePop", "placePop", "document", "state",
    "descendantIds", "ancestorIds", "ticketPicker", "openFromMenu",
    "openMovePopover", "openAssignPopover", "openPriorityPopover", "openPointsPopover", "ticketById",
    `${block}\nreturn { ticketActions, renderActionMenu, kebabMenu, contextMenu, bindContextMenu };`,
  )(
    (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!),
    (n: string) => `<svg class="ic"><use href="#ic-${n}"></use></svg>`,
    (m: Record<string, unknown>) => posted.push(m),
    () => false,
    () => calls.push("closePop"),
    (pop: unknown, anchor: unknown) => placed.push({ pop, anchor }),
    document,
    state,
    () => ["desc"],
    () => ["anc"],
    (anchor: unknown, exclude: string[], cb: (id: string) => void) => {
      calls.push(`picker:${exclude.join(",")}`);
      cb("picked");
    },
    (id: string) => calls.push(`open:${id}`),
    (card: { getAttribute: (k: string) => string }) => calls.push(`move:${card.getAttribute("data-id")}`),
    (card: { getAttribute: (k: string) => string }) => calls.push(`assign:${card.getAttribute("data-id")}`),
    (card: { getAttribute: (k: string) => string }) => calls.push(`priority:${card.getAttribute("data-id")}`),
    (card: { getAttribute: (k: string) => string }) => calls.push(`points:${card.getAttribute("data-id")}`),
    (id: string) => (tickets as { id: string }[]).find((t) => t.id === id) ?? null,
  ) as Api;
  return { api, posted, calls, placed, state };
}

const labels = (actions: Action[]) => actions.map((a) => a.label);

describe("ticket actions list (ticket 47315b: stories 7-21)", () => {
  it("finds the ticket-actions block", () => {
    expect(block).not.toBe("");
  });

  it("lists every action for a ticket with a parent, in group order", () => {
    const { api } = load();
    const actions = api.ticketActions({ id: "t1", parent: "p1" }, {});
    expect(labels(actions)).toEqual([
      "Open", "Change status…", "Assign…", "Set priority…", "Set points…",
      "Add sub-issue…", "Set parent…", "Add dependency…", "Remove from parent", "Delete ticket…",
    ]);
    expect(actions.map((a) => a.group)).toEqual([
      "open", "field", "field", "field", "field", "rel", "rel", "rel", "rel", "danger",
    ]);
    expect(actions.every((a) => a.icon)).toBe(true);
  });

  it("omits Remove from parent when the ticket has no parent", () => {
    const { api } = load();
    expect(labels(api.ticketActions({ id: "t1" }, {}))).not.toContain("Remove from parent");
  });

  it("marks only Delete as destructive, and last", () => {
    const { api } = load();
    const actions = api.ticketActions({ id: "t1", parent: "p1" }, {});
    expect(actions.filter((a) => a.group === "danger").map((a) => a.label)).toEqual(["Delete ticket…"]);
    expect(actions[actions.length - 1]!.group).toBe("danger");
  });

  it("acts on the ticket it was built for", () => {
    const { api, posted, calls } = load();
    const actions = api.ticketActions({ id: "t1", parent: "p1", dependsOn: ["d1"] }, {});
    const run = (label: string) => actions.find((a) => a.label === label)!.run();

    run("Open");
    run("Change status…");
    run("Assign…");
    run("Set priority…");
    run("Set points…");
    expect(calls).toEqual(["open:t1", "move:t1", "assign:t1", "priority:t1", "points:t1"]);

    run("Add sub-issue…");
    run("Set parent…");
    run("Add dependency…");
    run("Remove from parent");
    run("Delete ticket…");
    expect(posted).toEqual([
      { command: "setParent", id: "picked", value: "t1" },
      { command: "setParent", id: "t1", value: "picked" },
      { command: "addDep", id: "t1", value: "picked" },
      { command: "setParent", id: "t1", value: "" },
      { command: "deleteTicket", id: "t1" },
    ]);
    expect(calls.filter((c) => c.startsWith("picker"))).toEqual(["picker:t1,desc,anc", "picker:t1,desc", "picker:t1,d1"]);
  });

  it("renders a separator between groups, an icon per item and the danger class", () => {
    const { api } = load();
    const pop = api.renderActionMenu(api.ticketActions({ id: "t1", parent: "p1" }, {}));
    expect(pop.className).toBe("popover menu");
    expect(pop.innerHTML.match(/class="pop-sep"/g)).toHaveLength(3);
    expect(pop.innerHTML.match(/<button/g)).toHaveLength(10);
    expect(pop.innerHTML.match(/#ic-/g)).toHaveLength(10);
    expect(pop.innerHTML).toMatch(/class="pop-item danger" data-i="9"/);
    expect(pop.innerHTML.match(/danger/g)).toHaveLength(1);
  });

  it("closes the menu before running the clicked action", () => {
    const { api, calls } = load();
    const pop = api.renderActionMenu(api.ticketActions({ id: "t1" }, {}));
    pop.clicks[0]!();
    expect(calls).toEqual(["closePop", "open:t1"]);
  });

  it("shows identical actions from the kebab and the right-click menu", () => {
    const { api, placed } = load();
    const t = { id: "t1", parent: "p1" };
    api.kebabMenu({ kind: "button" }, t);
    api.contextMenu(fakeEvent(), t);
    expect(placed).toHaveLength(2);
    expect((placed[0]!.pop as { innerHTML: string }).innerHTML).toBe((placed[1]!.pop as { innerHTML: string }).innerHTML);
  });
});

describe("right-click handler (ticket 47315b: stories 7-21)", () => {
  const anchorRect = (placed: { anchor: unknown }[]) =>
    (placed[0]!.anchor as { getBoundingClientRect: () => { left: number; top: number; bottom: number } }).getBoundingClientRect();

  it("suppresses the native menu and opens at the cursor, 4px under the placement offset", () => {
    const { api, placed, calls } = load();
    const e = fakeEvent();
    api.contextMenu(e, { id: "t1" });
    expect(e.prevented).toBe(1);
    expect(calls).toEqual(["closePop"]);
    const rect = anchorRect(placed);
    expect([rect.left, rect.top, rect.bottom + 4]).toEqual([40, 60, 60]);
  });

  it("falls back to the row corner when the Menu key reports no pointer", () => {
    const { api, placed } = load();
    api.contextMenu(fakeEvent(0, 0), { id: "t1" });
    const rect = anchorRect(placed);
    expect([rect.left, rect.top]).toEqual([108, 130]);
  });

  it("hands focus back to the right-clicked row", () => {
    const { api, placed } = load();
    focused.length = 0;
    api.contextMenu(fakeEvent(), { id: "t1" });
    (placed[0]!.anchor as { focus: () => void }).focus();
    expect(focused).toEqual(["row"]);
  });

  it("targets the right-clicked id and leaves the Selection alone", () => {
    const { api, posted, calls, state, placed } = load();
    api.contextMenu(fakeEvent(), { id: "other" });
    expect(state.selectedId).toBe("sel");
    expect(posted).toEqual([]);
    expect(calls).toEqual(["closePop"]);

    // Clicking Assign in that menu works on the right-clicked ticket, not on "sel".
    (placed[0]!.pop as { clicks: (() => void)[] }).clicks[2]!();
    expect(calls).toEqual(["closePop", "closePop", "assign:other"]);
    expect(state.selectedId).toBe("sel");
  });
});

describe("right-click wiring (ticket 47315b: stories 7-8)", () => {
  // A node that records its listeners, so the wiring can be fired like the browser would.
  const fakeNode = () => {
    const handlers: Record<string, (e: FakeEvent) => void> = {};
    return { handlers, addEventListener: (type: string, fn: (e: FakeEvent) => void) => (handlers[type] = fn) };
  };

  it("listens for contextmenu on the node and nothing else", () => {
    const { api } = load([{ id: "t1" }]);
    const node = fakeNode();
    api.bindContextMenu(node, "t1");
    expect(Object.keys(node.handlers)).toEqual(["contextmenu"]);
  });

  it("opens the menu for the bound Ticket and suppresses the native menu", () => {
    const { api, placed } = load([{ id: "t1" }, { id: "t2" }]);
    const node = fakeNode();
    api.bindContextMenu(node, "t2");
    const e = fakeEvent();
    node.handlers.contextmenu!(e);
    expect(e.prevented).toBe(1);
    expect(placed).toHaveLength(1);
    const html = (placed[0]!.pop as { innerHTML: string }).innerHTML;
    expect(html).toContain("Delete ticket");
  });

  it("acts on the bound id even when another Ticket is the Selection", () => {
    const { api, calls, placed } = load([{ id: "sel" }, { id: "t2" }]);
    const node = fakeNode();
    api.bindContextMenu(node, "t2");
    node.handlers.contextmenu!(fakeEvent());
    (placed[0]!.pop as { clicks: (() => void)[] }).clicks[2]!();
    expect(calls).toContain("assign:t2");
  });

  it("leaves the native menu alone when the Ticket is gone from the list", () => {
    const { api, placed } = load([]);
    const node = fakeNode();
    api.bindContextMenu(node, "gone");
    const e = fakeEvent();
    node.handlers.contextmenu!(e);
    expect(e.prevented).toBe(0);
    expect(placed).toEqual([]);
  });
});
