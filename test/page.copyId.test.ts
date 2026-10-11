import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The page is one IIFE with no exports and the repo has no jsdom; the copy-id block sits between
// two marker comments and is evaluated with stubbed collaborators (ticket `00aa36`).
const js = readFileSync(new URL("../media/ticgit.js", import.meta.url), "utf8");
const block = js.split("// --- copy-id:begin ---")[1]?.split("// --- copy-id:end ---")[0] ?? "";

interface Badge {
  getAttribute: (name: string) => string | null;
  classList: { contains: (c: string) => boolean };
}
const badge = (id: string | null, ...classes: string[]): Badge => ({
  getAttribute: (name) => (name === "data-copy" ? id : null),
  classList: { contains: (c) => classes.includes(c) },
});
const targetIn = (n: Badge | null) => ({ closest: (sel: string) => (sel === ".copyid" ? n : null) });

function load() {
  const posted: Record<string, unknown>[] = [];
  const api = new Function(
    "post",
    `var copyAnchor = null;\n${block}\nreturn { onCopyIdClick, copyIdFrom, anchor: function () { return copyAnchor; } };`,
  )((m: Record<string, unknown>) => posted.push(m)) as {
    onCopyIdClick: (t: unknown, clickCount?: number) => boolean;
    copyIdFrom: (b: Badge | null) => boolean;
    anchor: () => Badge | null;
  };
  return { api, posted };
}

describe("copy ticket id from the detail (ticket 00aa36)", () => {
  it("copies the full id on a single click of the detail id badge", () => {
    const { api, posted } = load();
    const b = badge("a1b2c3d4-0000-4000-8000-000000000001", "copyid", "copyid-click");

    expect(api.onCopyIdClick(targetIn(b))).toBe(true);

    expect(posted).toEqual([{ command: "copyId", id: "a1b2c3d4-0000-4000-8000-000000000001" }]);
    expect(api.anchor()).toBe(b);
  });

  it("does not copy again on the second click of a double-click", () => {
    const { api, posted } = load();
    const b = badge("abc", "copyid", "copyid-click");

    api.onCopyIdClick(targetIn(b), 1);
    expect(api.onCopyIdClick(targetIn(b), 2)).toBe(true);

    expect(posted).toEqual([{ command: "copyId", id: "abc" }]);
  });

  it("swallows but does not copy on a single click of a row or card badge", () => {
    const { api, posted } = load();

    expect(api.onCopyIdClick(targetIn(badge("abc", "copyid")))).toBe(true);

    expect(posted).toEqual([]);
  });

  it("ignores clicks outside any id badge", () => {
    const { api, posted } = load();

    expect(api.onCopyIdClick(targetIn(null))).toBe(false);

    expect(posted).toEqual([]);
  });

  it("copies nothing when the badge carries no id", () => {
    const { api, posted } = load();

    expect(api.copyIdFrom(badge(null, "copyid", "copyid-click"))).toBe(false);

    expect(posted).toEqual([]);
  });
});
