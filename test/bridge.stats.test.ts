import { describe, expect, it } from "vitest";
import { TicgitClient } from "../src/cli/ticgitClient";
import { parseStats, type Stats } from "../src/cli/types";
import { parseInbound } from "../src/host/inbound";
import { statsMessage } from "../src/host/wireState";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok, type Invocation, type Reply } from "./support/fakeCommandRunner";

const sampleStatsJson = JSON.stringify({
  assignees: { alice: 2 },
  closed: 3,
  closed_7d: 1,
  created_7d: 4,
  open: 5,
  states: { new: 2, open: 3 },
  tags: { bug: 2, feature: 1 },
  total: 8,
  with_comments: 6,
});

describe("parseStats", () => {
  it("parses full stats json into camelCase Stats object", () => {
    const parsed = parseStats(sampleStatsJson);
    expect(parsed).toEqual({
      assignees: { alice: 2 },
      closed: 3,
      closed7d: 1,
      created7d: 4,
      open: 5,
      states: { new: 2, open: 3 },
      tags: { bug: 2, feature: 1 },
      total: 8,
      withComments: 6,
    });
  });

  it("parses minimal {'total': 0} with zeros and empty maps", () => {
    const parsed = parseStats('{"total":0}');
    expect(parsed).toEqual({
      assignees: {},
      closed: 0,
      closed7d: 0,
      created7d: 0,
      open: 0,
      states: {},
      tags: {},
      total: 0,
      withComments: 0,
    });
  });

  it("handles empty object by defaulting all numbers to 0 and maps to empty objects", () => {
    const parsed = parseStats("{}");
    expect(parsed).toEqual({
      assignees: {},
      closed: 0,
      closed7d: 0,
      created7d: 0,
      open: 0,
      states: {},
      tags: {},
      total: 0,
      withComments: 0,
    });
  });

  it("drops map values that are not numbers and ignores non-object map fields", () => {
    const parsed = parseStats(
      JSON.stringify({
        states: { open: 2, invalid: "string", alsoInvalid: null, bad: {} },
        tags: "not-an-object",
        assignees: null,
      }),
    );
    expect(parsed.states).toEqual({ open: 2 });
    expect(parsed.tags).toEqual({});
    expect(parsed.assignees).toEqual({});
  });

  it("throws when body is a JSON array", () => {
    expect(() => parseStats("[]")).toThrow("expected a JSON object from `ti stats`");
  });

  it("throws when body is not a JSON object (primitive or null)", () => {
    expect(() => parseStats("null")).toThrow("expected a JSON object from `ti stats`");
    expect(() => parseStats('"string"')).toThrow("expected a JSON object from `ti stats`");
    expect(() => parseStats("123")).toThrow("expected a JSON object from `ti stats`");
  });
});

describe("TicgitClient.stats", () => {
  it("runs stats with --json and exact argv ['stats', '--json']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: sampleStatsJson, stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const stats = await client.stats();
    expect(capturedArgs).toEqual(["stats", "--json"]);
    expect(stats).toEqual({
      assignees: { alice: 2 },
      closed: 3,
      closed7d: 1,
      created7d: 4,
      open: 5,
      states: { new: 2, open: 3 },
      tags: { bug: 2, feature: 1 },
      total: 8,
      withComments: 6,
    });
  });
});

describe("parseInbound stats command", () => {
  it("parses valid stats command", () => {
    expect(parseInbound({ command: "stats" })).toEqual({
      command: "stats",
    });
  });
});

describe("statsMessage helper", () => {
  it("formats successful RunResult with stats and empty error", () => {
    const dummyStats: Stats = {
      assignees: {},
      closed: 0,
      closed7d: 0,
      created7d: 0,
      open: 0,
      states: {},
      tags: {},
      total: 0,
      withComments: 0,
    };
    expect(statsMessage({ ok: true, value: dummyStats })).toEqual({
      command: "stats",
      stats: dummyStats,
      error: "",
    });
  });

  it("formats failed RunResult with null stats and error string", () => {
    expect(statsMessage({ ok: false, error: "failed to get stats" })).toEqual({
      command: "stats",
      stats: null,
      error: "failed to get stats",
    });
  });
});

function statsScript(statsReply: Reply = ok(sampleStatsJson)) {
  return (inv: Invocation): Reply => {
    if (inv.args[0] === "stats") return statsReply;
    if (inv.args[0] === "list") return ok("[]");
    if (inv.args[0] === "views") return ok("");
    if (inv.exe === "git") return ok("me@example.com\n");
    return ok("");
  };
}

describe("stats message through the webview bridge", () => {
  it("runs argv ['stats', '--json'] and posts stats message with camelCase Stats", async () => {
    const h = createHarness({ script: statsScript(ok(sampleStatsJson)) });

    await h.send({ command: "stats" });

    const statsInvocations = h.runner.invocations.filter((i) => i.args[0] === "stats");
    expect(statsInvocations).toEqual([
      { exe: DEFAULT_TI, args: ["stats", "--json"], cwd: "/repo" },
    ]);

    const statsMessages = h.posted.filter((m) => m.command === "stats");
    expect(statsMessages).toEqual([
      {
        command: "stats",
        stats: {
          assignees: { alice: 2 },
          closed: 3,
          closed7d: 1,
          created7d: 4,
          open: 5,
          states: { new: 2, open: 3 },
          tags: { bug: 2, feature: 1 },
          total: 8,
          withComments: 6,
        },
        error: "",
      },
    ]);
  });

  it("posts stats: null and error text on failing ti stats", async () => {
    const h = createHarness({ script: statsScript(fail("ti stats crashed")) });

    await h.send({ command: "stats" });

    const statsMessages = h.posted.filter((m) => m.command === "stats");
    expect(statsMessages).toEqual([
      {
        command: "stats",
        stats: null,
        error: "ti stats crashed",
      },
    ]);
  });

  it("posts error 'The workspace is not trusted.' and runs no ti when untrusted", async () => {
    const h = createHarness({ trusted: false, script: statsScript() });

    await h.send({ command: "stats" });

    const statsInvocations = h.runner.invocations.filter((i) => i.args[0] === "stats");
    expect(statsInvocations).toHaveLength(0);

    const statsMessages = h.posted.filter((m) => m.command === "stats");
    expect(statsMessages).toEqual([
      {
        command: "stats",
        stats: null,
        error: "The workspace is not trusted.",
      },
    ]);
  });

  it("does NOT run list again (no reload)", async () => {
    const h = createHarness({ script: statsScript() });

    const listCountBefore = h.runner.invocations.filter((i) => i.args[0] === "list").length;

    await h.send({ command: "stats" });

    const listCountAfter = h.runner.invocations.filter((i) => i.args[0] === "list").length;
    expect(listCountAfter).toBe(listCountBefore);
  });
});
