import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTicketJson } from "../src/cli/types";
import { TicgitClient } from "../src/cli/ticgitClient";
import { parseInbound } from "../src/host/inbound";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok, type Invocation, type Reply } from "./support/fakeCommandRunner";

const ID = "a1b2c3d4-0000-4000-8000-000000000001";
const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const showJson = readFileSync(new URL("./fixtures/show.json", import.meta.url), "utf8");

function tiScript(shownJson = showJson, writeReply: Reply = ok("")) {
  return (inv: Invocation): Reply => {
    if (inv.args[0] === "show") return ok(shownJson);
    if (inv.args[0] === "list") return ok(listJson);
    if (inv.args[0] === "views") return ok("");
    if (inv.exe === "git") return ok("me@example.com\n");
    return writeReply;
  };
}

describe("Ticket code and meta parsing (ticket `89bcec`)", () => {
  it("parses code URI and meta entries from JSON", () => {
    const raw = {
      ...JSON.parse(showJson),
      code: "https://h/p:main",
      meta: { sprint: "42", reviewer: "alice" },
    };
    const ticket = parseTicketJson(JSON.stringify(raw));
    expect(ticket.code).toBe("https://h/p:main");
    expect(ticket.meta).toEqual({ sprint: "42", reviewer: "alice" });
  });

  it("defaults code to empty string and meta to empty object when null or missing", () => {
    const raw = {
      ...JSON.parse(showJson),
      code: null,
      meta: undefined,
    };
    const ticket = parseTicketJson(JSON.stringify(raw));
    expect(ticket.code).toBe("");
    expect(ticket.meta).toEqual({});
  });

  it("filters non-string values from meta object", () => {
    const raw = {
      ...JSON.parse(showJson),
      meta: { valid: "yes", invalidNum: 123, invalidObj: { x: 1 }, invalidNull: null },
    };
    const ticket = parseTicketJson(JSON.stringify(raw));
    expect(ticket.meta).toEqual({ valid: "yes" });
  });

  it("carries code and meta in detail message posted to webview", async () => {
    const customShow = JSON.stringify({
      ...JSON.parse(showJson),
      code: "https://h/p:main",
      meta: { priority_tag: "high" },
    });
    const h = createHarness({ script: tiScript(customShow) });

    await h.send({ command: "show", id: ID });

    const detailMsg = h.posted.find((m) => m.command === "detail");
    expect(detailMsg).toBeDefined();
    expect(detailMsg.ticket).toMatchObject({
      id: ID,
      code: "https://h/p:main",
      meta: { priority_tag: "high" },
    });
  });
});

describe("TicgitClient code and meta operations (ticket `89bcec`)", () => {
  it("setCode sets a URI and clears when blank", async () => {
    const invocations: { args: string[] }[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          invocations.push({ args });
          return { exitCode: 0, stdout: "", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.setCode(ID, "https://github.com/x/y:main");
    expect(invocations[0]?.args).toEqual(["code", "https://github.com/x/y:main", "--ticket", ID]);

    await client.setCode(ID, "");
    expect(invocations[1]?.args).toEqual(["code", "--clear", "--ticket", ID]);

    await client.setCode(ID, "   ");
    expect(invocations[2]?.args).toEqual(["code", "--clear", "--ticket", ID]);
  });

  it("setMeta writes the value via a temporary file and deletes the temp file afterwards", async () => {
    let capturedArgs: string[] = [];
    let fileContentAtCallTime: string | null = null;
    let filePathAtCallTime: string | null = null;

    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          const fileIndex = args.indexOf("--file");
          if (fileIndex !== -1 && fileIndex + 1 < args.length) {
            const path = args[fileIndex + 1]!;
            filePathAtCallTime = path;
            fileContentAtCallTime = readFileSync(path, "utf8") as string;
          }
          return { exitCode: 0, stdout: "", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.setMeta(ID, "sprint", "42");

    expect(capturedArgs.slice(0, 4)).toEqual(["meta", "sprint", "--ticket", ID]);
    expect(capturedArgs).toContain("--file");
    expect(fileContentAtCallTime).toBe("42");
    expect(filePathAtCallTime).not.toBeNull();
    expect(existsSync(filePathAtCallTime!)).toBe(false);
  });

  it("setMeta with empty value writes an empty file", async () => {
    let fileContentAtCallTime: string | null = null;

    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          const fileIndex = args.indexOf("--file");
          if (fileIndex !== -1 && fileIndex + 1 < args.length) {
            const path = args[fileIndex + 1]!;
            fileContentAtCallTime = readFileSync(path, "utf8") as string;
          }
          return { exitCode: 0, stdout: "", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.setMeta(ID, "sprint", "");

    expect(fileContentAtCallTime).toBe("");
  });
});

describe("Inbound message parsing for setCode and setMeta (ticket `89bcec`)", () => {
  it("parses setCode with code or value property, trimming whitespace", () => {
    expect(parseInbound({ command: "setCode", id: ID, code: "https://h/p:main" })).toEqual({
      command: "setCode",
      id: ID,
      code: "https://h/p:main",
    });
    expect(parseInbound({ command: "setCode", id: ID, value: "https://h/p:main" })).toEqual({
      command: "setCode",
      id: ID,
      code: "https://h/p:main",
    });
    expect(parseInbound({ command: "setCode", id: ID, value: "  https://h/p:main  " })).toEqual({
      command: "setCode",
      id: ID,
      code: "https://h/p:main",
    });
    // Blank code is allowed and means clear
    expect(parseInbound({ command: "setCode", id: ID, value: "" })).toEqual({
      command: "setCode",
      id: ID,
      code: "",
    });
    expect(parseInbound({ command: "setCode", id: ID, value: "   " })).toEqual({
      command: "setCode",
      id: ID,
      code: "",
    });
  });

  it("rejects setCode without id", () => {
    expect(parseInbound({ command: "setCode", code: "https://h/p:main" })).toBeNull();
    expect(parseInbound({ command: "setCode", id: "", code: "https://h/p:main" })).toBeNull();
    expect(parseInbound({ command: "setCode", id: "   ", code: "https://h/p:main" })).toBeNull();
  });

  it("parses setMeta with id, trimmed field, and preserves untrimmed value", () => {
    expect(parseInbound({ command: "setMeta", id: ID, field: " sprint ", value: " 42 \n" })).toEqual({
      command: "setMeta",
      id: ID,
      field: "sprint",
      value: " 42 \n",
    });
    // Empty value is allowed
    expect(parseInbound({ command: "setMeta", id: ID, field: "sprint", value: "" })).toEqual({
      command: "setMeta",
      id: ID,
      field: "sprint",
      value: "",
    });
  });

  it("rejects setMeta without id or without field", () => {
    expect(parseInbound({ command: "setMeta", field: "sprint", value: "42" })).toBeNull();
    expect(parseInbound({ command: "setMeta", id: "", field: "sprint", value: "42" })).toBeNull();
    expect(parseInbound({ command: "setMeta", id: ID, field: "", value: "42" })).toBeNull();
    expect(parseInbound({ command: "setMeta", id: ID, field: "   ", value: "42" })).toBeNull();
  });
});

describe("Bridge execution for setCode and setMeta (ticket `89bcec`)", () => {
  it("setCode with URI runs ti code with URI and refreshes", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "setCode", id: ID, value: "https://github.com/x/y:main" });

    const nonReads = h.runner.invocations.filter((i) => i.args[0] !== "list" && i.args[0] !== "views");
    expect(nonReads).toEqual([
      { exe: DEFAULT_TI, args: ["code", "https://github.com/x/y:main", "--ticket", ID], cwd: "/repo" },
    ]);
    // Mutate reloads the ticket list
    expect(h.runner.invocations.map((i) => i.args[0])).toContain("list");
  });

  it("setCode with blank code runs ti code --clear", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "setCode", id: ID, value: "" });

    const nonReads = h.runner.invocations.filter((i) => i.args[0] !== "list" && i.args[0] !== "views");
    expect(nonReads).toEqual([
      { exe: DEFAULT_TI, args: ["code", "--clear", "--ticket", ID], cwd: "/repo" },
    ]);
  });

  it("ignores setCode with no id", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "setCode", id: "", value: "https://h/p" });

    expect(h.runner.invocations).toEqual([]);
  });

  it("setMeta runs ti meta with field, ticket and temp file", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "setMeta", id: ID, field: "sprint", value: "42" });

    const nonReads = h.runner.invocations.filter((i) => i.args[0] !== "list" && i.args[0] !== "views");
    expect(nonReads).toHaveLength(1);
    expect(nonReads[0]!.args.slice(0, 4)).toEqual(["meta", "sprint", "--ticket", ID]);
    expect(nonReads[0]!.args).toContain("--file");
    expect(h.runner.invocations.map((i) => i.args[0])).toContain("list");
  });

  it("ignores setMeta with blank field", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "setMeta", id: ID, field: "   ", value: "42" });

    expect(h.runner.invocations).toEqual([]);
  });

  it("raises native error notification when ti code fails", async () => {
    const h = createHarness({
      script: (inv) => (inv.args[0] === "code" ? fail("fatal: failed to set code URI") : tiScript()(inv)),
    });

    await h.send({ command: "setCode", id: ID, value: "https://h/p" });

    expect(h.notifications()).toHaveLength(1);
    expect(h.notifications()[0]?.level).toBe("error");
    expect(h.notifications()[0]?.message).toContain("fatal: failed to set code URI");
  });
});
