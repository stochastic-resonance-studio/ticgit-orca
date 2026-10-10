import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The page is one IIFE with no exports and the repo has no jsdom; the split block sits between two
// marker comments and is evaluated with stubbed collaborators (ticket `3662f8`, stories 22-33 and
// 40 of spec `82b07e`). The drag itself and the layout are manual checks.
const js = readFileSync(new URL("../media/ticgit.js", import.meta.url), "utf8");
const block = js.split("// --- split:begin ---")[1]?.split("// --- split:end ---")[0] ?? "";

interface Api {
  clampFrac: (frac: number, width: number) => number;
  applyListWidth: () => void;
  rememberListFrac: (frac: number) => void;
  escapeDeselects: (ctx: { listView: boolean; hasSelection: boolean; busy: boolean; typing: boolean }) => boolean;
  clearSelection: () => void;
}

function load({ mode = "list", selectedId = null as string | null, width = 1000 } = {}) {
  const posted: Record<string, unknown>[] = [];
  const calls: string[] = [];
  const list = { style: { width: "" } };
  const state: Record<string, unknown> = { selectedId, detailTicket: selectedId ? { id: selectedId } : null, detailHistory: selectedId ? {} : null };
  const view = { mode };
  const layoutEl = { getBoundingClientRect: () => ({ left: 0, width }) };
  const detail = {};
  const api = new Function(
    "el", "state", "view", "post", "renderList", "renderDetail",
    `${block}\nreturn { clampFrac, applyListWidth, rememberListFrac, escapeDeselects, clearSelection };`,
  )(
    (id: string) => (id === "list" ? list : id === "layout" ? layoutEl : detail),
    state,
    view,
    (m: Record<string, unknown>) => posted.push(m),
    () => calls.push("renderList"),
    (target: unknown) => calls.push(target === detail ? "renderDetail" : "renderDetail:wrong-target"),
  ) as Api;
  return { api, list, state, posted, calls };
}

describe("page list/detail split (spec 82b07e: stories 22-33)", () => {
  it("finds the split block", () => {
    expect(block).not.toBe("");
  });

  it("picks the wide ratio with no Selection and the narrow one with a Selection", () => {
    const wide = load({ width: 1000 });
    wide.api.applyListWidth();
    expect(wide.list.style.width).toBe("70%");
    const narrow = load({ selectedId: "t1", width: 1000 });
    narrow.api.applyListWidth();
    expect(narrow.list.style.width).toBe("44%");
  });

  it("does not touch the list width on the board", () => {
    const { api, list } = load({ mode: "board" });
    api.applyListWidth();
    expect(list.style.width).toBe("");
  });

  it("keeps the list at 220px and the detail at 260px", () => {
    const { api } = load();
    expect(api.clampFrac(0.05, 1000)).toBeCloseTo(0.22);
    expect(api.clampFrac(0.99, 1000)).toBeCloseTo(0.74);
    expect(api.clampFrac(0.5, 1000)).toBe(0.5);
  });

  it("lets the list minimum win when the container is too narrow for both", () => {
    const { api } = load();
    expect(api.clampFrac(0.9, 400)).toBeCloseTo(220 / 400);
    expect(api.clampFrac(0.1, 400)).toBeCloseTo(220 / 400);
  });

  it("clamps a stored ratio against a narrow container when applying it", () => {
    const { api, list } = load({ width: 400 });
    api.applyListWidth();
    expect(Number.parseFloat(list.style.width)).toBeCloseTo(55);
  });

  it("remembers a dragged ratio per state, independently", () => {
    const wide = load({ width: 1000 });
    wide.api.rememberListFrac(0.6);
    wide.api.applyListWidth();
    expect(wide.list.style.width).toBe("60%");

    // Same page, now with a Selection: the narrow ratio is untouched, then retuned on its own.
    const { api, list, state } = load({ width: 1000 });
    api.rememberListFrac(0.6);
    state.selectedId = "t1";
    state.detailTicket = { id: "t1" };
    api.applyListWidth();
    expect(list.style.width).toBe("44%");
    api.rememberListFrac(0.3);
    api.applyListWidth();
    expect(list.style.width).toBe("30%");
    state.selectedId = null;
    state.detailTicket = null;
    api.applyListWidth();
    expect(list.style.width).toBe("60%");
  });
});

describe("page Esc-to-deselect (spec 82b07e: stories 30-33)", () => {
  const ctx = { listView: true, hasSelection: true, busy: false, typing: false };

  it("deselects in list view with a Selection, nothing open, not typing", () => {
    expect(load().api.escapeDeselects(ctx)).toBe(true);
  });

  it("stands down on the board, with no Selection, with something open, or while typing", () => {
    const { api } = load();
    expect(api.escapeDeselects({ ...ctx, listView: false })).toBe(false);
    expect(api.escapeDeselects({ ...ctx, hasSelection: false })).toBe(false);
    expect(api.escapeDeselects({ ...ctx, busy: true })).toBe(false);
    expect(api.escapeDeselects({ ...ctx, typing: true })).toBe(false);
  });

  it("clears the Selection, detail and history, redraws, widens, and only tells the host to stop following", () => {
    const { api, state, posted, calls, list } = load({ selectedId: "t1" });
    api.clearSelection();
    expect(state).toMatchObject({ selectedId: null, detailTicket: null, detailHistory: null });
    expect(calls).toEqual(["renderList", "renderDetail"]);
    expect(list.style.width).toBe("70%");
    expect(posted).toEqual([{ command: "closeDetail" }]);
  });
});
