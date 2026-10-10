import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The page is one IIFE with no exports and the repo has no jsdom; the date helpers sit between two
// marker comments and are evaluated together with the markdown block that defines `esc`
// (ticket `6a8802`, stories 1-6 of spec `82b07e`).
const js = readFileSync(new URL("../media/ticgit.js", import.meta.url), "utf8");
const section = (name: string) => js.split(`// --- ${name}:begin ---`)[1]?.split(`// --- ${name}:end ---`)[0] ?? "";
const block = section("dates");
const { relTime, dateSpan } = new Function(
  `${section("markdown")}\n${block}\nreturn { relTime, dateSpan };`,
)() as {
  relTime: (iso: string | undefined) => { rel: string; full: string } | null;
  dateSpan: (iso: string | undefined) => string;
};

const NOW = Date.parse("2026-10-10T12:00:00Z");
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();
const rel = (seconds: number) => relTime(ago(seconds))?.rel;

describe("page created dates (spec 82b07e: stories 1-6)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("finds the dates block", () => {
    expect(block).not.toBe("");
  });

  it("reads just-created and future stamps as 'just now', never negative", () => {
    expect(rel(0)).toBe("just now");
    expect(rel(59)).toBe("just now");
    expect(rel(-3600)).toBe("just now");
  });

  it("counts minutes from one minute on", () => {
    expect(rel(60)).toBe("1m ago");
    expect(rel(59 * 60 + 59)).toBe("59m ago");
  });

  it("switches to hours, days, weeks, months and years at their boundaries", () => {
    expect(rel(3600)).toBe("1h ago");
    expect(rel(24 * 3600 - 1)).toBe("23h ago");
    expect(rel(24 * 3600)).toBe("1d ago");
    expect(rel(7 * 24 * 3600 - 1)).toBe("6d ago");
    expect(rel(7 * 24 * 3600)).toBe("1w ago");
    expect(rel(30 * 24 * 3600 - 1)).toBe("4w ago");
    expect(rel(30 * 24 * 3600)).toBe("1mo ago");
    expect(rel(365 * 24 * 3600 - 1)).toBe("12mo ago");
    expect(rel(365 * 24 * 3600)).toBe("1y ago");
  });

  it("renders nothing for a missing or unparseable date", () => {
    for (const bad of [undefined, "", "not a date"]) {
      expect(relTime(bad)).toBeNull();
      expect(dateSpan(bad)).toBe("");
    }
  });

  it("carries the full local timestamp as the native tooltip", () => {
    const iso = ago(3 * 24 * 3600);
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, "0");
    const full = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;

    expect(relTime(iso)?.full).toBe(full);
    expect(dateSpan(iso)).toBe(`<span class="date" title="Created ${full}">3d ago</span>`);
  });
});
