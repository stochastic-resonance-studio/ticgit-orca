import { describe, expect, it } from "vitest";
import { TicgitClient } from "../src/cli/ticgitClient";
import { parseUsers } from "../src/cli/types";
import { parseInbound } from "../src/host/inbound";
import { usersMessage } from "../src/host/wireState";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok, type Invocation, type Reply } from "./support/fakeCommandRunner";

const sampleUsersJson = JSON.stringify({
  me: ["a@b.c"],
  team: ["lead@b.c", "dev@b.c"],
});

describe("parseUsers", () => {
  it("parses sample JSON into Record<string, string[]>", () => {
    const parsed = parseUsers('{"me":["a@b.c"]}');
    expect(parsed).toEqual({ me: ["a@b.c"] });
  });

  it("parses multiple users with arrays of emails", () => {
    const parsed = parseUsers(sampleUsersJson);
    expect(parsed).toEqual({
      me: ["a@b.c"],
      team: ["lead@b.c", "dev@b.c"],
    });
  });

  it("parses empty object '{}' to {}", () => {
    const parsed = parseUsers("{}");
    expect(parsed).toEqual({});
  });

  it("filters non-string values inside arrays and ignores non-array properties", () => {
    const parsed = parseUsers(
      JSON.stringify({
        me: ["a@b.c", 123, null, true],
        invalid: "not-an-array",
        alsoBad: { nested: true },
      }),
    );
    expect(parsed).toEqual({ me: ["a@b.c"] });
  });

  it("throws when body is a JSON array", () => {
    expect(() => parseUsers("[]")).toThrow("expected a JSON object from `ti users`");
  });

  it("throws when body is not a JSON object", () => {
    expect(() => parseUsers("null")).toThrow("expected a JSON object from `ti users`");
    expect(() => parseUsers('"string"')).toThrow("expected a JSON object from `ti users`");
    expect(() => parseUsers("123")).toThrow("expected a JSON object from `ti users`");
  });
});

describe("TicgitClient users methods", () => {
  it("users() runs ['users', '--json']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: '{"me":["a@b.c"]}', stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const res = await client.users();
    expect(capturedArgs).toEqual(["users", "--json"]);
    expect(res).toEqual({ me: ["a@b.c"] });
  });

  it("usersAdd(nick, email) runs ['users', 'add', nick, email]", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Added a@b.c to user me\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.usersAdd("me", "a@b.c");
    expect(capturedArgs).toEqual(["users", "add", "me", "a@b.c"]);
  });

  it("usersRemove(nick) runs ['users', 'rm', nick] without email", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Removed user me\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.usersRemove("me");
    expect(capturedArgs).toEqual(["users", "rm", "me"]);
  });

  it("usersRemove(nick, email) runs ['users', 'rm', nick, email] with email", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Removed email a@b.c from user me\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.usersRemove("me", "a@b.c");
    expect(capturedArgs).toEqual(["users", "rm", "me", "a@b.c"]);
  });
});

describe("parseInbound users commands", () => {
  it("parses usersList command", () => {
    expect(parseInbound({ command: "usersList" })).toEqual({ command: "usersList" });
  });

  it("parses usersAdd command with trimmed nick and email", () => {
    expect(parseInbound({ command: "usersAdd", nick: "  me  ", email: " a@b.c " })).toEqual({
      command: "usersAdd",
      nick: "me",
      email: "a@b.c",
    });
  });

  it("drops usersAdd command with blank nick or email", () => {
    expect(parseInbound({ command: "usersAdd", nick: "", email: "a@b.c" })).toBeNull();
    expect(parseInbound({ command: "usersAdd", nick: "me", email: "   " })).toBeNull();
    expect(parseInbound({ command: "usersAdd", nick: "me" })).toBeNull();
  });

  it("parses usersRemove command with nick and optional email", () => {
    expect(parseInbound({ command: "usersRemove", nick: "  me  ", email: " a@b.c " })).toEqual({
      command: "usersRemove",
      nick: "me",
      email: "a@b.c",
    });
    expect(parseInbound({ command: "usersRemove", nick: "me" })).toEqual({
      command: "usersRemove",
      nick: "me",
      email: null,
    });
    expect(parseInbound({ command: "usersRemove", nick: "me", email: "" })).toEqual({
      command: "usersRemove",
      nick: "me",
      email: null,
    });
  });

  it("drops usersRemove command with blank nick", () => {
    expect(parseInbound({ command: "usersRemove", nick: "" })).toBeNull();
    expect(parseInbound({ command: "usersRemove", nick: "   " })).toBeNull();
  });
});

describe("usersMessage helper", () => {
  it("formats successful RunResult with users and empty error", () => {
    expect(usersMessage({ ok: true, value: { me: ["a@b.c"] } })).toEqual({
      command: "users",
      users: { me: ["a@b.c"] },
      error: "",
    });
  });

  it("formats failed RunResult with empty users and error string", () => {
    expect(usersMessage({ ok: false, error: "failed to read users" })).toEqual({
      command: "users",
      users: {},
      error: "failed to read users",
    });
  });
});

function usersScript(options?: {
  usersReply?: Reply;
  addReply?: Reply;
  rmReply?: Reply;
}) {
  const usersReply = options?.usersReply ?? ok('{"me":["a@b.c"]}');
  const addReply = options?.addReply ?? ok("Added\n");
  const rmReply = options?.rmReply ?? ok("Removed\n");

  return (inv: Invocation): Reply => {
    if (inv.args[0] === "users") {
      if (inv.args[1] === "--json") return usersReply;
      if (inv.args[1] === "add") return addReply;
      if (inv.args[1] === "rm") return rmReply;
    }
    if (inv.args[0] === "list") return ok("[]");
    if (inv.args[0] === "views") return ok("");
    if (inv.exe === "git") return ok("me@example.com\n");
    return ok("");
  };
}

describe("users messages through webview bridge", () => {
  it("usersList runs ['users', '--json'] and posts users message", async () => {
    const h = createHarness({ script: usersScript({ usersReply: ok('{"me":["a@b.c"]}') }) });

    await h.send({ command: "usersList" });

    const usersInvocations = h.runner.invocations.filter((i) => i.args[0] === "users");
    expect(usersInvocations).toEqual([
      { exe: DEFAULT_TI, args: ["users", "--json"], cwd: "/repo" },
    ]);

    const usersMessages = h.posted.filter((m) => m.command === "users");
    expect(usersMessages).toEqual([
      {
        command: "users",
        users: { me: ["a@b.c"] },
        error: "",
      },
    ]);
  });

  it("usersAdd runs ['users', 'add', nick, email] THEN ['users', '--json'] and posts fresh map", async () => {
    let callCount = 0;
    const h = createHarness({
      script: (inv: Invocation): Reply => {
        if (inv.args[0] === "users") {
          if (inv.args[1] === "add") return ok("Added\n");
          if (inv.args[1] === "--json") {
            callCount++;
            return ok(JSON.stringify({ me: ["a@b.c", "new@b.c"] }));
          }
        }
        if (inv.args[0] === "list") return ok("[]");
        if (inv.args[0] === "views") return ok("");
        if (inv.exe === "git") return ok("me@example.com\n");
        return ok("");
      },
    });

    await h.send({ command: "usersAdd", nick: "me", email: "new@b.c" });

    const usersInvocations = h.runner.invocations.filter((i) => i.args[0] === "users");
    expect(usersInvocations.map((i) => i.args)).toEqual([
      ["users", "add", "me", "new@b.c"],
      ["users", "--json"],
    ]);

    const usersMessages = h.posted.filter((m) => m.command === "users");
    expect(usersMessages).toEqual([
      {
        command: "users",
        users: { me: ["a@b.c", "new@b.c"] },
        error: "",
      },
    ]);
  });

  it("usersRemove without email runs ['users', 'rm', nick] THEN ['users', '--json']", async () => {
    const h = createHarness({
      script: (inv: Invocation): Reply => {
        if (inv.args[0] === "users") {
          if (inv.args[1] === "rm") return ok("Removed\n");
          if (inv.args[1] === "--json") return ok("{}");
        }
        if (inv.args[0] === "list") return ok("[]");
        if (inv.args[0] === "views") return ok("");
        if (inv.exe === "git") return ok("me@example.com\n");
        return ok("");
      },
    });

    await h.send({ command: "usersRemove", nick: "me" });

    const usersInvocations = h.runner.invocations.filter((i) => i.args[0] === "users");
    expect(usersInvocations.map((i) => i.args)).toEqual([
      ["users", "rm", "me"],
      ["users", "--json"],
    ]);

    const usersMessages = h.posted.filter((m) => m.command === "users");
    expect(usersMessages).toEqual([
      {
        command: "users",
        users: {},
        error: "",
      },
    ]);
  });

  it("usersRemove with email runs ['users', 'rm', nick, email] THEN ['users', '--json']", async () => {
    const h = createHarness({
      script: (inv: Invocation): Reply => {
        if (inv.args[0] === "users") {
          if (inv.args[1] === "rm") return ok("Removed\n");
          if (inv.args[1] === "--json") return ok('{"me":["other@b.c"]}');
        }
        if (inv.args[0] === "list") return ok("[]");
        if (inv.args[0] === "views") return ok("");
        if (inv.exe === "git") return ok("me@example.com\n");
        return ok("");
      },
    });

    await h.send({ command: "usersRemove", nick: "me", email: "a@b.c" });

    const usersInvocations = h.runner.invocations.filter((i) => i.args[0] === "users");
    expect(usersInvocations.map((i) => i.args)).toEqual([
      ["users", "rm", "me", "a@b.c"],
      ["users", "--json"],
    ]);

    const usersMessages = h.posted.filter((m) => m.command === "users");
    expect(usersMessages).toEqual([
      {
        command: "users",
        users: { me: ["other@b.c"] },
        error: "",
      },
    ]);
  });

  it("failing add posts users: {} and error: 'boom' with no re-read", async () => {
    const h = createHarness({ script: usersScript({ addReply: fail("boom") }) });

    await h.send({ command: "usersAdd", nick: "me", email: "a@b.c" });

    const usersInvocations = h.runner.invocations.filter((i) => i.args[0] === "users");
    expect(usersInvocations.map((i) => i.args)).toEqual([
      ["users", "add", "me", "a@b.c"],
    ]);

    const usersMessages = h.posted.filter((m) => m.command === "users");
    expect(usersMessages).toEqual([
      {
        command: "users",
        users: {},
        error: "boom",
      },
    ]);
  });

  it("blank nick or email on add is ignored (nothing run, nothing posted)", async () => {
    const h = createHarness({ script: usersScript() });

    await h.send({ command: "usersAdd", nick: "", email: "a@b.c" });
    await h.send({ command: "usersAdd", nick: "me", email: "   " });

    const usersInvocations = h.runner.invocations.filter((i) => i.args[0] === "users");
    expect(usersInvocations).toHaveLength(0);

    const usersMessages = h.posted.filter((m) => m.command === "users");
    expect(usersMessages).toHaveLength(0);
  });

  it("does NOT run list again (no reload)", async () => {
    const h = createHarness({ script: usersScript() });
    const listCountBefore = h.runner.invocations.filter((i) => i.args[0] === "list").length;

    await h.send({ command: "usersList" });
    await h.send({ command: "usersAdd", nick: "me", email: "a@b.c" });
    await h.send({ command: "usersRemove", nick: "me" });

    const listCountAfter = h.runner.invocations.filter((i) => i.args[0] === "list").length;
    expect(listCountAfter).toBe(listCountBefore);
  });
});
