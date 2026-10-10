import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// No jsdom, so the detail-stability block (ticket `d24805`, stories 34-38 of spec `82b07e`) is
// evaluated on its own. It decides when renderDetail may skip a rebuild; scroll and unsent-text
// preservation, and the focus behavior, are manual checks listed on the ticket.
const js = readFileSync(new URL("../media/ticgit.js", import.meta.url), "utf8");
const block = js.split("// --- detail-stable:begin ---")[1]?.split("// --- detail-stable:end ---")[0] ?? "";

type T = Record<string, unknown>;
interface Api {
  detailSig: (t: T, history: unknown, byId: Record<string, T>) => string;
  detailFields: (d: FakePane) => Record<string, FakeField>;
  paneShows: (d: FakePane, id: string, sig: string) => boolean;
  forgetDetail: (d: FakePane) => void;
  markDetail: (d: FakePane, id: string, sig: string) => void;
}
interface FakeField {
  className: string;
}
interface FakePane {
  attrs: Record<string, string>;
  getAttribute: (k: string) => string | null;
  setAttribute: (k: string, v: string) => void;
  removeAttribute: (k: string) => void;
  querySelectorAll: () => FakeField[];
}
const api = new Function(`${block}\nreturn { detailSig, detailFields, paneShows, forgetDetail, markDetail };`)() as Api;

const pane = (fields: FakeField[] = []): FakePane => {
  const attrs: Record<string, string> = {};
  return {
    attrs,
    getAttribute: (k) => attrs[k] ?? null,
    setAttribute: (k, v) => void (attrs[k] = v),
    removeAttribute: (k) => void delete attrs[k],
    querySelectorAll: () => fields,
  };
};

const ticket = (): T => ({ id: "a", title: "A", comments: [], parent: "p", children: ["c"], dependsOn: ["d"], blocks: ["b"] });
const linked = (): Record<string, T> => ({
  p: { id: "p", title: "Parent", state: "open" },
  c: { id: "c", title: "Child", state: "open" },
  d: { id: "d", title: "Dep", state: "open" },
  b: { id: "b", title: "Blocked", state: "open" },
});

describe("page detail stability (spec 82b07e: stories 34-38)", () => {
  it("finds the detail-stable block", () => {
    expect(block).not.toBe("");
  });

  it("gives the same signature for an identical ticket pushed again", () => {
    expect(api.detailSig(ticket(), null, linked())).toBe(api.detailSig(ticket(), null, linked()));
  });

  it("changes when the ticket content changes", () => {
    const next = { ...ticket(), title: "A2" };
    expect(api.detailSig(next, null, linked())).not.toBe(api.detailSig(ticket(), null, linked()));
  });

  it("changes when history is loaded", () => {
    const history = { id: "a", entries: [], error: "" };
    expect(api.detailSig(ticket(), history, linked())).not.toBe(api.detailSig(ticket(), null, linked()));
  });

  it("changes when a linked ticket's title or state changes", () => {
    for (const id of ["p", "c", "d", "b"]) {
      const byTitle = linked();
      byTitle[id] = { ...byTitle[id], title: "Renamed" };
      expect(api.detailSig(ticket(), null, byTitle)).not.toBe(api.detailSig(ticket(), null, linked()));
      const byState = linked();
      byState[id] = { ...byState[id], state: "resolved" };
      expect(api.detailSig(ticket(), null, byState)).not.toBe(api.detailSig(ticket(), null, linked()));
    }
  });

  it("changes when a linked ticket is closed without its state changing", () => {
    const closed = linked();
    closed.c = { ...closed.c, status: "closed" };
    expect(api.detailSig(ticket(), null, closed)).not.toBe(api.detailSig(ticket(), null, linked()));
  });

  it("ignores unrelated tickets and copes with a linked ticket missing from the list", () => {
    const withExtra = { ...linked(), z: { id: "z", title: "Other", state: "open" } };
    expect(api.detailSig(ticket(), null, withExtra)).toBe(api.detailSig(ticket(), null, linked()));
    expect(() => api.detailSig(ticket(), null, {})).not.toThrow();
  });

  it("does not need linked tickets for a ticket without relations", () => {
    expect(api.detailSig({ id: "a", title: "A" }, null, {})).toBe(api.detailSig({ id: "a", title: "A" }, null, linked()));
  });
});

describe("page detail pane bookkeeping (spec 82b07e: stories 34-36)", () => {
  it("remembers which Ticket and signature a pane shows, and forgets both together", () => {
    const d = pane();
    expect(api.paneShows(d, "a", "s1")).toBe(false);
    api.markDetail(d, "a", "s1");
    expect(api.paneShows(d, "a", "s1")).toBe(true);
    expect(api.paneShows(d, "a", "s2")).toBe(false);
    expect(api.paneShows(d, "b", "s1")).toBe(false);
    api.forgetDetail(d);
    expect(d.attrs).toEqual({});
  });

  it("keys inputs by class list, skips unclassed ones and keeps repeated class lists apart", () => {
    const a = { className: "cmtBox" };
    const b = { className: " metaKey  wide " };
    const c = { className: "metaKey wide" };
    const none = { className: "" };
    const fields = api.detailFields(pane([a, none, b, c]));
    expect(Object.keys(fields)).toEqual(["cmtBox", "metaKey.wide", "metaKey.wide#2"]);
    expect(fields["metaKey.wide"]).toBe(b);
    expect(fields["metaKey.wide#2"]).toBe(c);
  });
});
