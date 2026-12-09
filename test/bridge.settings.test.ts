import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness } from "./support/harness";
import { ok } from "./support/fakeCommandRunner";
import type { Invocation } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const script = (inv: Invocation) => ok(inv.args[0] === "list" ? listJson : "");

// Same defaults as the JetBrains plugin's TicgitSettings.State, plus the list/board default view.
const DEFAULTS = {
  defaultView: "list",
  defaultListTree: true,
  defaultGroupByEpic: false,
  blockedDragPolicy: "WARN",
  showRelationshipBadges: true,
};

describe("live-applied UI settings (ticket c07bc3)", () => {
  it("hands the page its settings before the first state, defaulting like the JetBrains plugin", async () => {
    const h = createHarness({ script });

    await h.send({ command: "ready" });

    expect(h.configMessages()).toEqual([DEFAULTS]);
    expect(h.posted.findIndex((m) => m.command === "config")).toBeLessThan(
      h.posted.findIndex((m) => m.command === "state"),
    );
  });

  it("carries configured values to the page", async () => {
    const h = createHarness({
      script,
      settings: {
        defaultView: "board",
        defaultListTree: false,
        defaultGroupByEpic: true,
        blockedDragPolicy: "BLOCK",
        showRelationshipBadges: false,
      },
    });

    await h.send({ command: "ready" });

    expect(h.configMessages()).toEqual([
      {
        defaultView: "board",
        defaultListTree: false,
        defaultGroupByEpic: true,
        blockedDragPolicy: "BLOCK",
        showRelationshipBadges: false,
      },
    ]);
  });

  it("pushes a changed setting to the open page at once, without a reload or any ti call", async () => {
    const h = createHarness({ script });
    await h.send({ command: "ready" });
    const before = h.runner.all.length;

    h.changeSettings({ blockedDragPolicy: "ALLOW" });
    h.changeSettings({ defaultGroupByEpic: true, defaultView: "board" });
    h.changeSettings({ showRelationshipBadges: false, defaultListTree: false });

    expect(h.configMessages()).toEqual([
      DEFAULTS,
      { ...DEFAULTS, blockedDragPolicy: "ALLOW" },
      { ...DEFAULTS, blockedDragPolicy: "ALLOW", defaultGroupByEpic: true, defaultView: "board" },
      {
        defaultView: "board",
        defaultListTree: false,
        defaultGroupByEpic: true,
        blockedDragPolicy: "ALLOW",
        showRelationshipBadges: false,
      },
    ]);
    expect(h.runner.all).toHaveLength(before);
  });

  it("goes back to the default when a setting is reset", async () => {
    const h = createHarness({ script, settings: { blockedDragPolicy: "BLOCK" } });
    await h.send({ command: "ready" });

    h.changeSettings({ blockedDragPolicy: undefined });

    expect(h.configMessages().at(-1)).toEqual(DEFAULTS);
  });

  it("falls back to the default for each invalid value and keeps the valid ones", async () => {
    const h = createHarness({
      script,
      settings: {
        defaultView: "kanban",
        defaultListTree: "yes",
        defaultGroupByEpic: 1,
        blockedDragPolicy: "warn",
        showRelationshipBadges: false,
      },
    });

    await h.send({ command: "ready" });

    expect(h.configMessages()).toEqual([{ ...DEFAULTS, showRelationshipBadges: false }]);

    h.changeSettings({ blockedDragPolicy: 42, showRelationshipBadges: null, defaultView: "board" });

    expect(h.configMessages().at(-1)).toEqual({ ...DEFAULTS, defaultView: "board" });
  });

  it("stays quiet when a change leaves the effective settings as they were", async () => {
    const h = createHarness({ script });
    await h.send({ command: "ready" });

    h.changeSettings({ blockedDragPolicy: "bogus" }); // invalid: still the default
    h.changeSettings({ "some.other.setting": true });

    expect(h.configMessages()).toEqual([DEFAULTS]);
  });

  it("declares every setting in orca-plugin.json with the same default the page gets", async () => {
    const manifest = JSON.parse(readFileSync(new URL("../orca-plugin.json", import.meta.url), "utf8"));
    const declared = Object.fromEntries(
      manifest.contributes.settings.map((s: { key: string }) => [`ticgit.${s.key}`, s]),
    );
    const h = createHarness({ script });
    await h.send({ command: "ready" });
    const sent = h.configMessages()[0];

    for (const [key, value] of Object.entries(sent)) {
      expect(declared[`ticgit.${key}`]?.default, key).toEqual(value);
    }
    expect(declared["ticgit.blockedDragPolicy"].enum).toEqual(["WARN", "ALLOW", "BLOCK"]);
    expect(declared["ticgit.defaultView"].enum).toEqual(["list", "board"]);
  });

  it("stops pushing once the page is gone", async () => {
    const h = createHarness({ script });
    await h.send({ command: "ready" });

    h.detach();
    h.changeSettings({ blockedDragPolicy: "ALLOW" });

    expect(h.configMessages()).toEqual([DEFAULTS]);
  });
});
