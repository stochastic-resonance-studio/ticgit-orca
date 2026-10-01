import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TicgitClient } from "../src/cli/ticgitClient";
import { parseInbound } from "../src/host/inbound";
import { successText, syncErrorText } from "../src/service/messages";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok, type Invocation, type Reply } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");

type Harness = ReturnType<typeof createHarness>;
const argvs = (h: Harness) => h.runner.invocations.map((i) => i.args);

interface ScriptOpts {
  write?: (inv: Invocation) => Reply;
}

function script(opts: ScriptOpts = {}) {
  return (inv: Invocation): Reply => {
    if (inv.exe === "git") return ok("me@example.com\n");
    if (inv.args[0] === "list" && inv.args.includes("--json")) return ok(listJson);
    if (inv.args[0] === "views" && inv.args.length === 1) return ok("");
    return opts.write ? opts.write(inv) : ok("");
  };
}

describe("TicgitClient import methods (ticket `e1d31f`)", () => {
  function createClient(onRun: (args: string[]) => void) {
    return new TicgitClient(
      {
        run: async (_exe, args) => {
          onRun(args);
          return { exitCode: 0, stdout: "", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );
  }

  it("importGh without repo runs ti import gh", async () => {
    let captured: string[] = [];
    const client = createClient((args) => { captured = args; });
    await client.importGh();
    expect(captured).toEqual(["import", "gh"]);
  });

  it("importGh with blank repo runs ti import gh", async () => {
    let captured: string[] = [];
    const client = createClient((args) => { captured = args; });
    await client.importGh("   ");
    expect(captured).toEqual(["import", "gh"]);
  });

  it("importGh with repo runs ti import gh --repo <repo>", async () => {
    let captured: string[] = [];
    const client = createClient((args) => { captured = args; });
    await client.importGh("acme/widgets");
    expect(captured).toEqual(["import", "gh", "--repo", "acme/widgets"]);
  });

  it("importLinear with neither team nor limit runs ti import linear", async () => {
    let captured: string[] = [];
    const client = createClient((args) => { captured = args; });
    await client.importLinear();
    expect(captured).toEqual(["import", "linear"]);
  });

  it("importLinear with team only runs ti import linear --team <team>", async () => {
    let captured: string[] = [];
    const client = createClient((args) => { captured = args; });
    await client.importLinear("ENG");
    expect(captured).toEqual(["import", "linear", "--team", "ENG"]);
  });

  it("importLinear with team and limit runs ti import linear --team <team> --limit <limit>", async () => {
    let captured: string[] = [];
    const client = createClient((args) => { captured = args; });
    await client.importLinear("ENG", 25);
    expect(captured).toEqual(["import", "linear", "--team", "ENG", "--limit", "25"]);
  });

  it("importLinear with limit only runs ti import linear --limit <limit>", async () => {
    let captured: string[] = [];
    const client = createClient((args) => { captured = args; });
    await client.importLinear("   ", 100);
    expect(captured).toEqual(["import", "linear", "--limit", "100"]);
  });
});

describe("importLinear messages (ticket `e1d31f`)", () => {
  it("provides success text for importLinear", () => {
    expect(successText("importLinear" as any)).toEqual({
      title: "Import complete",
      body: "Finished importing issues from Linear.",
    });
  });

  it("provides friendly syncErrorText for importLinear failures", () => {
    expect(syncErrorText("importLinear" as any, "Error: LINEAR_API_KEY environment variable not set.")).toEqual({
      title: "Linear import unavailable",
      body: "Linear import needs a Linear API token in the environment and a valid team key. Set it up, then retry (leave the team blank to list available teams).",
    });
  });
});

describe("parseInbound import commands (ticket `e1d31f`)", () => {
  it("parses importGh with no repo as repo: null", () => {
    expect(parseInbound({ command: "importGh" })).toEqual({
      command: "importGh",
      repo: null,
    });
  });

  it("parses importGh with non-blank repo", () => {
    expect(parseInbound({ command: "importGh", repo: "  acme/widgets  " })).toEqual({
      command: "importGh",
      repo: "acme/widgets",
    });
  });

  it("parses importGh with blank repo as repo: null", () => {
    expect(parseInbound({ command: "importGh", repo: "   " })).toEqual({
      command: "importGh",
      repo: null,
    });
  });

  it("parses importLinear with team and limit", () => {
    expect(parseInbound({ command: "importLinear", team: "  ENG  ", limit: "25" })).toEqual({
      command: "importLinear",
      team: "ENG",
      limit: 25,
    });
  });

  it("parses importLinear with numeric limit", () => {
    expect(parseInbound({ command: "importLinear", team: "ENG", limit: 50 })).toEqual({
      command: "importLinear",
      team: "ENG",
      limit: 50,
    });
  });

  it("parses importLinear with absent or blank fields as null", () => {
    expect(parseInbound({ command: "importLinear" })).toEqual({
      command: "importLinear",
      team: null,
      limit: null,
    });
    expect(parseInbound({ command: "importLinear", team: "   ", limit: "" })).toEqual({
      command: "importLinear",
      team: null,
      limit: null,
    });
  });

  it.each(["abc", "0", "-3", "3.5", "-1.5"])(
    "drops invalid limit %s to null",
    (badLimit) => {
      expect(parseInbound({ command: "importLinear", team: "ENG", limit: badLimit })).toEqual({
        command: "importLinear",
        team: "ENG",
        limit: null,
      });
    },
  );
});

describe("importGh and importLinear through webview bridge (ticket `e1d31f`)", () => {
  it("runs `ti import gh` when repo is omitted or null", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "importGh" });

    expect(argvs(h)).toEqual([["import", "gh"], ["list", "--all", "--subissues", "--json"]]);
    expect(h.runner.invocations.every((i) => i.exe === DEFAULT_TI && i.cwd === "/repo")).toBe(true);
  });

  it("runs `ti import gh --repo <repo>` when repo is supplied", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "importGh", repo: "acme/widgets" });

    expect(argvs(h)).toEqual([
      ["import", "gh", "--repo", "acme/widgets"],
      ["list", "--all", "--subissues", "--json"],
    ]);
  });

  it("runs `ti import linear --team <team> --limit <limit>`", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "importLinear", team: "ENG", limit: "25" });

    expect(argvs(h)).toEqual([
      ["import", "linear", "--team", "ENG", "--limit", "25"],
      ["list", "--all", "--subissues", "--json"],
    ]);
  });

  it.each(["abc", "0", "-3"])(
    "drops invalid limit %s when running ti import linear",
    async (badLimit) => {
      const h = createHarness({ script: script() });

      await h.send({ command: "importLinear", team: "ENG", limit: badLimit });

      expect(argvs(h)).toEqual([
        ["import", "linear", "--team", "ENG"],
        ["list", "--all", "--subissues", "--json"],
      ]);
    },
  );

  it("raises native info message on successful Linear import", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "importLinear", team: "ENG" });

    expect(h.notifications()).toEqual([
      {
        level: "info",
        message: "TicGit: Import complete. Finished importing issues from Linear.",
        buttons: [],
      },
    ]);
  });

  it("raises friendly warning notification with Open Output on Linear import failure", async () => {
    const h = createHarness({
      script: script({ write: () => fail("Error: LINEAR_API_KEY environment variable not set.") }),
    });

    await h.send({ command: "importLinear", team: "ENG" });

    expect(h.notifications()).toEqual([
      {
        level: "warning",
        message:
          "TicGit: Linear import unavailable. Linear import needs a Linear API token in the environment and a valid team key. Set it up, then retry (leave the team blank to list available teams).",
        buttons: ["Open Output"],
      },
    ]);
  });
});

describe("page UI import overlay wiring (ticket `e1d31f`)", () => {
  const html = readFileSync(new URL("../media/ticgit.body.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../media/ticgit.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../media/ticgit.js", import.meta.url), "utf8");

  it("includes #importOverlay dialog in HTML with expected fields and classes", () => {
    expect(html).toContain('id="importOverlay"');
    expect(html).toContain('id="importCard"');
    expect(html).toContain('id="iovTitle"');
    expect(html).toContain('id="iovSource"');
    expect(html).toContain('id="iovRepo"');
    expect(html).toContain('id="iovTeam"');
    expect(html).toContain('id="iovLimit"');
    expect(html).toContain('id="iovError"');
    expect(html).toContain('id="iovCancel"');
    expect(html).toContain('id="iovRun"');
    expect(html).toContain('class="tbtn primary"');
  });

  it("includes import overlay and source visibility rules in CSS", () => {
    expect(css).toContain("#importOverlay");
    expect(css).toContain("#importCard");
    expect(css).toContain(".fl.gh-only, .fl.linear-only");
  });

  it("wires btnImport to showImport and configures handlers in JS", () => {
    expect(js).toContain("el('btnImport').onclick = function () { closePop(); showImport(); };");
    expect(js).toContain("function showImport()");
    expect(js).toContain("function hideImport()");
    expect(js).toContain("function runImport()");
    expect(js).toContain("function updateImportRows()");
    expect(js).toContain("!el('importOverlay').classList.contains('hidden')");
    expect(js).not.toContain("setHint(el('btnImport')");
  });
});
