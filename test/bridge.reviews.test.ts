import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TicgitClient } from "../src/cli/ticgitClient";
import { parseInbound } from "../src/host/inbound";
import { reviewMessage } from "../src/host/wireState";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok, type Invocation, type Reply } from "./support/fakeCommandRunner";

describe("TicgitClient review methods (ticket 7d6ec6)", () => {
  it("reviewList(false) runs ['review', 'list', '--json']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "[]\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const res = await (client as any).reviewList();
    expect(capturedArgs).toEqual(["review", "list", "--json"]);
    expect(res).toBe("[]\n");
  });

  it("reviewList(true) runs ['review', 'list', '--all', '--json']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "[]\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const res = await (client as any).reviewList(true);
    expect(capturedArgs).toEqual(["review", "list", "--all", "--json"]);
    expect(res).toBe("[]\n");
  });

  it("reviewList(false, 'open') runs ['review', 'list', '--status', 'open', '--json']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "[]\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const res = await (client as any).reviewList(false, "open");
    expect(capturedArgs).toEqual(["review", "list", "--status", "open", "--json"]);
    expect(res).toBe("[]\n");
  });

  it("reviewList(true, 'merged') runs ['review', 'list', '--all', '--status', 'merged', '--json']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "[]\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const res = await (client as any).reviewList(true, "merged");
    expect(capturedArgs).toEqual(["review", "list", "--all", "--status", "merged", "--json"]);
    expect(res).toBe("[]\n");
  });

  it("reviewShow() with no review runs ['review', 'show', '--json']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "{}\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const res = await (client as any).reviewShow();
    expect(capturedArgs).toEqual(["review", "show", "--json"]);
    expect(res).toBe("{}\n");
  });

  it("reviewShow(review) runs ['review', 'show', review, '--json']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "{}\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const res = await (client as any).reviewShow("main@1790846845");
    expect(capturedArgs).toEqual(["review", "show", "main@1790846845", "--json"]);
    expect(res).toBe("{}\n");
  });

  it("reviewNew({}) runs ['review', 'new']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Created review\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await (client as any).reviewNew({});
    expect(capturedArgs).toEqual(["review", "new"]);
  });

  it("reviewNew with ticket, title, reviewers runs repeated --reviewer flags", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Created review\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await (client as any).reviewNew({
      ticket: "a5ced6",
      title: "R1",
      reviewers: ["alice@example.com", "bob@example.com"],
    });
    expect(capturedArgs).toEqual([
      "review",
      "new",
      "--ticket",
      "a5ced6",
      "--title",
      "R1",
      "--reviewer",
      "alice@example.com",
      "--reviewer",
      "bob@example.com",
    ]);
  });

  it("reviewAddReviewer runs ['review', 'add-reviewer', review, email]", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Added reviewer\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await (client as any).reviewAddReviewer("main@1790846845", "alice@example.com");
    expect(capturedArgs).toEqual(["review", "add-reviewer", "main@1790846845", "alice@example.com"]);
  });

  it("reviewComment runs ['review', 'comment', review, body]", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Comment added\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await (client as any).reviewComment("main@1790846845", "looks good");
    expect(capturedArgs).toEqual(["review", "comment", "main@1790846845", "looks good"]);
  });

  it("reviewApprove runs ['review', 'approve', review]", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Approved\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await (client as any).reviewApprove("main@1790846845");
    expect(capturedArgs).toEqual(["review", "approve", "main@1790846845"]);
  });

  it("reviewRequestChanges runs ['review', 'request-changes', review, body]", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Requested changes\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await (client as any).reviewRequestChanges("main@1790846845", "needs fix");
    expect(capturedArgs).toEqual(["review", "request-changes", "main@1790846845", "needs fix"]);
  });

  it("reviewUpdate() with no review runs ['review', 'update']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Updated\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await (client as any).reviewUpdate();
    expect(capturedArgs).toEqual(["review", "update"]);
  });

  it("reviewUpdate(review) runs ['review', 'update', review]", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Updated\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await (client as any).reviewUpdate("main@1790846845");
    expect(capturedArgs).toEqual(["review", "update", "main@1790846845"]);
  });
});

describe("parseInbound review commands (ticket 7d6ec6)", () => {
  it("parses reviewList command with all boolean", () => {
    expect(parseInbound({ command: "reviewList" })).toEqual({ command: "reviewList", all: false });
    expect(parseInbound({ command: "reviewList", all: false })).toEqual({ command: "reviewList", all: false });
    expect(parseInbound({ command: "reviewList", all: "false" })).toEqual({ command: "reviewList", all: false });
    expect(parseInbound({ command: "reviewList", all: true })).toEqual({ command: "reviewList", all: true });
    expect(parseInbound({ command: "reviewList", all: "true" })).toEqual({ command: "reviewList", all: true });
  });

  it("parses reviewShow command with review string or null", () => {
    expect(parseInbound({ command: "reviewShow", review: " main@123 " })).toEqual({
      command: "reviewShow",
      review: "main@123",
    });
    expect(parseInbound({ command: "reviewShow", review: "" })).toEqual({
      command: "reviewShow",
      review: null,
    });
    expect(parseInbound({ command: "reviewShow", review: "   " })).toEqual({
      command: "reviewShow",
      review: null,
    });
    expect(parseInbound({ command: "reviewShow" })).toEqual({
      command: "reviewShow",
      review: null,
    });
  });

  it("parses reviewUpdate command with review string or null", () => {
    expect(parseInbound({ command: "reviewUpdate", review: " main@123 " })).toEqual({
      command: "reviewUpdate",
      review: "main@123",
    });
    expect(parseInbound({ command: "reviewUpdate", review: "" })).toEqual({
      command: "reviewUpdate",
      review: null,
    });
    expect(parseInbound({ command: "reviewUpdate", review: "   " })).toEqual({
      command: "reviewUpdate",
      review: null,
    });
    expect(parseInbound({ command: "reviewUpdate" })).toEqual({
      command: "reviewUpdate",
      review: null,
    });
  });

  it("parses reviewNew command with ticket, title, reviewers", () => {
    expect(
      parseInbound({
        command: "reviewNew",
        ticket: " a5ced6 ",
        title: " My Review ",
        reviewers: "a@x.io, b@x.io",
      }),
    ).toEqual({
      command: "reviewNew",
      all: false,
      ticket: "a5ced6",
      title: "My Review",
      reviewers: ["a@x.io", "b@x.io"],
    });

    expect(
      parseInbound({
        command: "reviewNew",
      }),
    ).toEqual({
      command: "reviewNew",
      all: false,
      ticket: null,
      title: null,
      reviewers: [],
    });
  });

  it("parses reviewAddReviewer with review and email, drops if either blank", () => {
    expect(
      parseInbound({
        command: "reviewAddReviewer",
        review: " main@123 ",
        email: " alice@example.com ",
      }),
    ).toEqual({
      command: "reviewAddReviewer",
      review: "main@123",
      email: "alice@example.com",
    });

    expect(parseInbound({ command: "reviewAddReviewer", review: "", email: "alice@example.com" })).toBeNull();
    expect(parseInbound({ command: "reviewAddReviewer", review: "main@123", email: "" })).toBeNull();
    expect(parseInbound({ command: "reviewAddReviewer", review: "main@123", email: "   " })).toBeNull();
  });

  it("parses reviewComment with review and non-blank body, drops if either blank", () => {
    expect(
      parseInbound({
        command: "reviewComment",
        review: " main@123 ",
        body: " looks good ",
      }),
    ).toEqual({
      command: "reviewComment",
      review: "main@123",
      body: "looks good",
    });

    expect(parseInbound({ command: "reviewComment", review: "", body: "looks good" })).toBeNull();
    expect(parseInbound({ command: "reviewComment", review: "main@123", body: "" })).toBeNull();
    expect(parseInbound({ command: "reviewComment", review: "main@123", body: "   " })).toBeNull();
  });

  it("parses reviewRequestChanges with review and non-blank body, drops if either blank", () => {
    expect(
      parseInbound({
        command: "reviewRequestChanges",
        review: " main@123 ",
        body: " needs tests ",
      }),
    ).toEqual({
      command: "reviewRequestChanges",
      review: "main@123",
      body: "needs tests",
    });

    expect(parseInbound({ command: "reviewRequestChanges", review: "", body: "needs tests" })).toBeNull();
    expect(parseInbound({ command: "reviewRequestChanges", review: "main@123", body: "" })).toBeNull();
    expect(parseInbound({ command: "reviewRequestChanges", review: "main@123", body: "   " })).toBeNull();
  });

  it("parses reviewApprove with review, drops if blank", () => {
    expect(
      parseInbound({
        command: "reviewApprove",
        review: " main@123 ",
      }),
    ).toEqual({
      command: "reviewApprove",
      review: "main@123",
    });

    expect(parseInbound({ command: "reviewApprove", review: "" })).toBeNull();
    expect(parseInbound({ command: "reviewApprove", review: "   " })).toBeNull();
  });
});

describe("reviewMessage helper (ticket 7d6ec6)", () => {
  it("formats successful RunResult with text and empty error", () => {
    expect(reviewMessage("list", { ok: true, value: "[{\"branch\":\"main\"}]" })).toEqual({
      command: "reviewData",
      kind: "list",
      text: "[{\"branch\":\"main\"}]",
      error: "",
    });

    expect(reviewMessage("show", { ok: true, value: "{\"branch\":\"main\"}" })).toEqual({
      command: "reviewData",
      kind: "show",
      text: "{\"branch\":\"main\"}",
      error: "",
    });
  });

  it("formats failed RunResult with empty text and error message", () => {
    expect(reviewMessage("list", { ok: false, error: "failed list" })).toEqual({
      command: "reviewData",
      kind: "list",
      text: "",
      error: "failed list",
    });

    expect(reviewMessage("show", { ok: false, error: "failed show" })).toEqual({
      command: "reviewData",
      kind: "show",
      text: "",
      error: "failed show",
    });
  });
});

describe("review messages through webview bridge (ticket 7d6ec6)", () => {
  const sampleReview = JSON.stringify({
    branch_id: "main@1790846845",
    branch: "main",
    ticket_id: "a5ced6d4-e3c5-487b-baf8-a724a359ca0c",
    ticket_ref: "a5ced6",
    title: "R1",
    description: "",
    status: "open",
    base_sha: "80d50ed3...",
    head_sha: "80d50ed3...",
    integration_sha: null,
    reviewers: [],
    revisions: [],
    messages: [],
    approvals: "-/0",
  });
  const sampleList = JSON.stringify([JSON.parse(sampleReview)]);
  const sampleShow = sampleReview;

  function reviewScript(options?: {
    listReply?: Reply;
    showReply?: Reply;
    newReply?: Reply;
    addReviewerReply?: Reply;
    commentReply?: Reply;
    approveReply?: Reply;
    requestChangesReply?: Reply;
    updateReply?: Reply;
  }) {
    const listReply = options?.listReply ?? ok(sampleList);
    const showReply = options?.showReply ?? ok(sampleShow);
    const newReply = options?.newReply ?? ok("Created review main@1790846845: R1\n");
    const addReviewerReply = options?.addReviewerReply ?? ok("Added reviewer\n");
    const commentReply = options?.commentReply ?? ok("Comment added\n");
    const approveReply = options?.approveReply ?? ok("Approved\n");
    const requestChangesReply = options?.requestChangesReply ?? ok("Changes requested\n");
    const updateReply = options?.updateReply ?? ok("Updated\n");

    return (inv: Invocation): Reply => {
      if (inv.args[0] === "review") {
        if (inv.args[1] === "list") return listReply;
        if (inv.args[1] === "show") return showReply;
        if (inv.args[1] === "new") return newReply;
        if (inv.args[1] === "add-reviewer") return addReviewerReply;
        if (inv.args[1] === "comment") return commentReply;
        if (inv.args[1] === "approve") return approveReply;
        if (inv.args[1] === "request-changes") return requestChangesReply;
        if (inv.args[1] === "update") return updateReply;
      }
      if (inv.args[0] === "list") return ok("[]");
      if (inv.args[0] === "views") return ok("");
      if (inv.exe === "git") return ok("me@example.com\n");
      return ok("");
    };
  }

  it("reviewList posts reviewData kind list", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({ command: "reviewList", all: false });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations).toEqual([
      { exe: DEFAULT_TI, args: ["review", "list", "--json"], cwd: "/repo" },
    ]);

    const msgs = h.posted.filter((m) => m.command === "reviewData");
    expect(msgs).toEqual([
      { command: "reviewData", kind: "list", text: sampleList, error: "" },
    ]);
  });

  it("reviewList with all adds --all", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({ command: "reviewList", all: true });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations).toEqual([
      { exe: DEFAULT_TI, args: ["review", "list", "--all", "--json"], cwd: "/repo" },
    ]);
  });

  it("reviewShow with no review runs ['review', 'show', '--json']", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({ command: "reviewShow", review: null });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations).toEqual([
      { exe: DEFAULT_TI, args: ["review", "show", "--json"], cwd: "/repo" },
    ]);

    const msgs = h.posted.filter((m) => m.command === "reviewData");
    expect(msgs).toEqual([
      { command: "reviewData", kind: "show", text: sampleShow, error: "" },
    ]);
  });

  it("reviewShow with a review runs ['review', 'show', id, '--json']", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({ command: "reviewShow", review: "main@1790846845" });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations).toEqual([
      { exe: DEFAULT_TI, args: ["review", "show", "main@1790846845", "--json"], cwd: "/repo" },
    ]);

    const msgs = h.posted.filter((m) => m.command === "reviewData");
    expect(msgs).toEqual([
      { command: "reviewData", kind: "show", text: sampleShow, error: "" },
    ]);
  });

  it("reviewNew with ticket and reviewers runs write then review list --json and posts kind list", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({
      command: "reviewNew",
      ticket: "a5ced6",
      title: null,
      reviewers: ["a@x.io", "b@x.io"],
    });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations).toEqual([
      {
        exe: DEFAULT_TI,
        args: ["review", "new", "--ticket", "a5ced6", "--reviewer", "a@x.io", "--reviewer", "b@x.io"],
        cwd: "/repo",
      },
      {
        exe: DEFAULT_TI,
        args: ["review", "list", "--json"],
        cwd: "/repo",
      },
    ]);

    const msgs = h.posted.filter((m) => m.command === "reviewData");
    expect(msgs).toEqual([
      { command: "reviewData", kind: "list", text: sampleList, error: "" },
    ]);
  });

  it("reviewComment runs write then review show id --json and posts kind show", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({ command: "reviewComment", review: "main@1790846845", body: "looks good" });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations).toEqual([
      {
        exe: DEFAULT_TI,
        args: ["review", "comment", "main@1790846845", "looks good"],
        cwd: "/repo",
      },
      {
        exe: DEFAULT_TI,
        args: ["review", "show", "main@1790846845", "--json"],
        cwd: "/repo",
      },
    ]);

    const msgs = h.posted.filter((m) => m.command === "reviewData");
    expect(msgs).toEqual([
      { command: "reviewData", kind: "show", text: sampleShow, error: "" },
    ]);
  });

  it("reviewApprove runs write then review show id --json and posts kind show", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({ command: "reviewApprove", review: "main@1790846845" });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations).toEqual([
      {
        exe: DEFAULT_TI,
        args: ["review", "approve", "main@1790846845"],
        cwd: "/repo",
      },
      {
        exe: DEFAULT_TI,
        args: ["review", "show", "main@1790846845", "--json"],
        cwd: "/repo",
      },
    ]);

    const msgs = h.posted.filter((m) => m.command === "reviewData");
    expect(msgs).toEqual([
      { command: "reviewData", kind: "show", text: sampleShow, error: "" },
    ]);
  });

  it("reviewAddReviewer runs write then review show id --json and posts kind show", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({ command: "reviewAddReviewer", review: "main@1790846845", email: "alice@example.com" });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations).toEqual([
      {
        exe: DEFAULT_TI,
        args: ["review", "add-reviewer", "main@1790846845", "alice@example.com"],
        cwd: "/repo",
      },
      {
        exe: DEFAULT_TI,
        args: ["review", "show", "main@1790846845", "--json"],
        cwd: "/repo",
      },
    ]);

    const msgs = h.posted.filter((m) => m.command === "reviewData");
    expect(msgs).toEqual([
      { command: "reviewData", kind: "show", text: sampleShow, error: "" },
    ]);
  });

  it("reviewRequestChanges runs write then review show id --json and posts kind show", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({ command: "reviewRequestChanges", review: "main@1790846845", body: "needs fix" });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations).toEqual([
      {
        exe: DEFAULT_TI,
        args: ["review", "request-changes", "main@1790846845", "needs fix"],
        cwd: "/repo",
      },
      {
        exe: DEFAULT_TI,
        args: ["review", "show", "main@1790846845", "--json"],
        cwd: "/repo",
      },
    ]);

    const msgs = h.posted.filter((m) => m.command === "reviewData");
    expect(msgs).toEqual([
      { command: "reviewData", kind: "show", text: sampleShow, error: "" },
    ]);
  });

  it("reviewUpdate with blank review runs ['review', 'update'] then ['review', 'show', '--json']", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({ command: "reviewUpdate", review: null });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations).toEqual([
      {
        exe: DEFAULT_TI,
        args: ["review", "update"],
        cwd: "/repo",
      },
      {
        exe: DEFAULT_TI,
        args: ["review", "show", "--json"],
        cwd: "/repo",
      },
    ]);

    const msgs = h.posted.filter((m) => m.command === "reviewData");
    expect(msgs).toEqual([
      { command: "reviewData", kind: "show", text: sampleShow, error: "" },
    ]);
  });

  it("reviewUpdate with an id runs ['review', 'update', id] then ['review', 'show', id, '--json']", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({ command: "reviewUpdate", review: "main@1790846845" });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations).toEqual([
      {
        exe: DEFAULT_TI,
        args: ["review", "update", "main@1790846845"],
        cwd: "/repo",
      },
      {
        exe: DEFAULT_TI,
        args: ["review", "show", "main@1790846845", "--json"],
        cwd: "/repo",
      },
    ]);

    const msgs = h.posted.filter((m) => m.command === "reviewData");
    expect(msgs).toEqual([
      { command: "reviewData", kind: "show", text: sampleShow, error: "" },
    ]);
  });

  it("request-changes or comment with a blank body is ignored (nothing run, nothing posted)", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({ command: "reviewComment", review: "main@1790846845", body: "   " });
    await h.send({ command: "reviewRequestChanges", review: "main@1790846845", body: "" });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations).toEqual([]);
    const msgs = h.posted.filter((m) => m.command === "reviewData");
    expect(msgs).toEqual([]);
  });

  it("failing write posts error and runs no re-read", async () => {
    const h = createHarness({
      script: reviewScript({
        approveReply: fail("boom"),
      }),
    });

    await h.send({ command: "reviewApprove", review: "main@1790846845" });

    const reviewInvocations = h.runner.invocations.filter((i) => i.args[0] === "review");
    expect(reviewInvocations.map((i) => i.args)).toEqual([
      ["review", "approve", "main@1790846845"],
    ]);

    const msgs = h.posted.filter((m) => m.command === "reviewData");
    expect(msgs).toEqual([
      { command: "reviewData", kind: "show", text: "", error: "boom" },
    ]);
  });

  it("none of review commands run the ticket list reload", async () => {
    const h = createHarness({ script: reviewScript() });

    await h.send({ command: "reviewList", all: false });
    await h.send({ command: "reviewShow", review: null });
    await h.send({ command: "reviewNew", ticket: null, title: null, reviewers: [] });
    await h.send({ command: "reviewAddReviewer", review: "main@123", email: "a@x.io" });
    await h.send({ command: "reviewComment", review: "main@123", body: "c" });
    await h.send({ command: "reviewApprove", review: "main@123" });
    await h.send({ command: "reviewRequestChanges", review: "main@123", body: "rc" });
    await h.send({ command: "reviewUpdate", review: null });

    const ticketListInvocations = h.runner.invocations.filter(
      (i) => i.args[0] === "list" && i.args.includes("--all") && i.args.includes("--subissues"),
    );
    expect(ticketListInvocations).toEqual([]);
  });
});

describe("page request-changes without a comment", () => {
  const js = readFileSync(new URL("../media/ticgit.js", import.meta.url), "utf8");

  it("shows an error in the panel instead of silently ignoring the click", () => {
    expect(js).toContain("Request changes needs a comment.");
  });
});
