import { describe, expect, it } from "vitest";
import { parseSyncResult } from "../src/cli/types";

const ref = (id: string, title: string) => ({ id, title });

describe("parseSyncResult (ticket 0352e0)", () => {
  it("reads the pulled, updated, pushed_total and push_retries keys of `ti sync --json`", () => {
    const text = JSON.stringify({
      remote: "origin",
      pulled: [ref("aaaaaa11-0000-0000-0000-000000000000", "New one")],
      updated: [ref("bbbbbb22-0000-0000-0000-000000000000", "Changed"), ref("cccccc33-0000-0000-0000-000000000000", "Also")],
      pushed_total: 58,
      push_retries: 2,
    });

    expect(parseSyncResult(text)).toEqual({
      pulled: [ref("aaaaaa11-0000-0000-0000-000000000000", "New one")],
      updated: [ref("bbbbbb22-0000-0000-0000-000000000000", "Changed"), ref("cccccc33-0000-0000-0000-000000000000", "Also")],
      pushedTotal: 58,
      pushRetries: 2,
    });
  });

  it("reads `ti push --json`, which has no pulled or updated keys", () => {
    expect(parseSyncResult('{"pushed_total": 3, "push_retries": 1}')).toEqual({ pulled: [], updated: [], pushedTotal: 3, pushRetries: 1 });
  });

  it.each([
    ["empty output", ""],
    ["plain text", "Push: 3 ticket(s) synced.\nDone."],
    ["a JSON array", "[]"],
    ["JSON null", "null"],
  ])("gives null for %s, so the caller falls back to the fixed text", (_why, text) => {
    expect(parseSyncResult(text)).toBeNull();
  });

  it("defaults a missing or mistyped field instead of failing", () => {
    expect(parseSyncResult('{"pulled": "x", "updated": null, "pushed_total": "7", "push_retries": -1}')).toEqual({
      pulled: [],
      updated: [],
      pushedTotal: null,
      pushRetries: 0,
    });
  });

  it("skips malformed ticket refs and tolerates a missing title", () => {
    const text = JSON.stringify({ pulled: [ref("a1", "ok"), 5, null, { title: "no id" }, { id: "b2" }], push_retries: 0 });

    expect(parseSyncResult(text)!.pulled).toEqual([ref("a1", "ok"), ref("b2", "")]);
  });
});
