import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const js = readFileSync(new URL("../media/ticgit.js", import.meta.url), "utf8");
const block = js.split("// --- managed-badge:begin ---")[1]?.split("// --- managed-badge:end ---")[0]?.replace(/^.*\n/, "") ?? "";

const badge = (managedBy: string) =>
  new Function("state", "esc", "ic", `${block}; return managedBadge();`)(
    { managedBy },
    (s: string) => s.replace(/</g, "&lt;"),
    (n: string) => `[${n}]`,
  ) as string;

describe("the lock in the column headers of a Managed Root (ticket 665659)", () => {
  it("names the manager, escaped, and is absent on an ordinary Root", () => {
    expect(badge("<planner>")).toBe('<span class="managed-badge" title="Managed by &lt;planner>">[lock]</span>');
    expect(badge("")).toBe("");
  });

  it("is in the headers of both board layouts", () => {
    expect(js.match(/\+ managedBadge\(\)/g)).toHaveLength(2);
  });
});
