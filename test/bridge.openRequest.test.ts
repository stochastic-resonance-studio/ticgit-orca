import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openRequestFile } from "../src/orca/orcaHostEnv";
import { ok, type Invocation } from "./support/fakeCommandRunner";
import { createHarness, type HarnessOptions } from "./support/harness";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const showJson = readFileSync(new URL("./fixtures/show.json", import.meta.url), "utf8");
const [FIRST, SECOND] = JSON.parse(listJson) as [{ id: string }, { id: string }];
const ID = FIRST.id;
const OTHER = SECOND.id;
const NOW = Date.parse("2026-12-30T14:00:00Z");

const script = (inv: Invocation) => ok(inv.args[0] === "list" ? listJson : inv.args[0] === "show" ? showJson : "");
const request = (ticket: string, ageSeconds = 0) => JSON.stringify({ ticket, at: new Date(NOW - ageSeconds * 1000).toISOString() });

type Harness = ReturnType<typeof createHarness>;
const gotos = (h: Harness) => h.posted.filter((m) => m.command === "goto").map((m) => m.id);
const harness = (opts: Partial<HarnessOptions> = {}) => createHarness({ script, ...opts });

describe("open request", () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW, toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());

  describe("a fresh request for a Ticket of the focused Root", () => {
    it("selects it in an open panel, once, and its file is deleted", async () => {
      const h = harness();
      await h.send({ command: "ready" });

      await h.openRequest.write("/repo", request(ID));
      expect(gotos(h)).toEqual([ID]);
      await h.send({ command: "show", id: ID });

      expect(h.openRequest.text("/repo")).toBeNull();
      await h.send({ command: "refresh" });
      await h.send({ command: "ready" });
      expect(gotos(h)).toEqual([ID]);
    });

    it("selects it when the panel boots for the first time", async () => {
      const h = harness();
      await h.openRequest.write("/repo", request(ID));

      await h.send({ command: "ready" });

      expect(gotos(h)).toEqual([ID]);
    });

    it("still selects it when it was written while the panel was closed and the plugin kept running", async () => {
      const h = harness();
      await h.send({ command: "ready" });
      await h.openRequest.write("/repo", request(ID)); // no page is there to answer
      h.posted.length = 0;

      await h.send({ command: "ready" });

      expect(gotos(h)).toEqual([ID]);
    });

    it("selects it when the focus arrives after the request", async () => {
      const h = harness({ root: "/work/a" });
      await h.send({ command: "ready" });
      await h.openRequest.write("/work/b", request(ID));
      expect(gotos(h)).toEqual([]);

      h.git.openRepository("/work/b");
      h.git.closeRepository("/work/a");
      await h.idle();

      expect(gotos(h)).toEqual([ID]);
      expect(h.openRequest.watched()).toEqual(["/work/b"]);
    });

    it("survives a focus move between worktrees of one repository before the panel opens", async () => {
      const h = harness({ root: "/work/a", commonDir: () => "/work/main/.git" });
      await h.start();
      await h.openRequest.write("/work/a", request(ID));
      h.git.openRepository("/work/b");
      h.git.closeRepository("/work/a");
      await h.idle();
      h.posted.length = 0;

      await h.send({ command: "ready" });

      expect(gotos(h)).toEqual([ID]);
    });

    it("takes a unique prefix of 6 characters", async () => {
      const h = harness();
      await h.send({ command: "ready" });

      await h.openRequest.write("/repo", request(OTHER.slice(0, 6)));

      expect(gotos(h)).toEqual([OTHER]);
    });

    it("works with the Watch git-meta setting off", async () => {
      const h = harness({ settings: { watchGitMeta: false } });
      await h.send({ command: "ready" });

      await h.openRequest.write("/repo", request(ID));

      expect(gotos(h)).toEqual([ID]);
    });

    it("finds a Ticket created after the last load", async () => {
      let tickets = JSON.stringify([FIRST]);
      const h = harness({ script: (inv) => (inv.args[0] === "list" ? ok(tickets) : script(inv)) });
      await h.send({ command: "ready" });
      tickets = listJson;

      await h.openRequest.write("/repo", request(OTHER));

      expect(gotos(h)).toEqual([OTHER]);
    });

    it("finds a Ticket created during a load that had already listed the Tickets", async () => {
      let lists = 0;
      let release = () => {};
      let started = () => {};
      const loading = new Promise<void>((resolve) => (started = resolve));
      const h = harness({
        script: (inv) => {
          if (inv.args[0] !== "list") return script(inv);
          if (++lists !== 2) return ok(lists === 1 ? JSON.stringify([FIRST]) : listJson);
          started();
          return new Promise((resolve) => (release = () => resolve(ok(JSON.stringify([FIRST])))));
        },
      });
      await h.send({ command: "ready" });
      const refreshed = h.send({ command: "refresh" });
      await loading;

      await h.openRequest.write("/repo", request(OTHER));
      release();
      await refreshed;
      await h.idle();

      expect(gotos(h)).toEqual([OTHER]);
    });

    it("counts until it is 60 seconds old", async () => {
      const h = harness();
      await h.send({ command: "ready" });

      await h.openRequest.write("/repo", request(ID, 59));

      expect(gotos(h)).toEqual([ID]);
    });

    it("runs only reads", async () => {
      const h = harness({ settings: { watchGitMeta: false } });
      await h.send({ command: "ready" });

      await h.openRequest.write("/repo", request(ID));
      await h.send({ command: "show", id: ID });

      expect(new Set(h.runner.invocations.map((i) => i.args[0]))).toEqual(new Set(["list", "show"]));
    });

    it("follows a second request for the same Ticket", async () => {
      const h = harness();
      await h.send({ command: "ready" });
      await h.openRequest.write("/repo", request(ID, 5));
      await h.send({ command: "show", id: ID });

      await h.openRequest.write("/repo", request(ID));

      expect(gotos(h)).toEqual([ID, ID]);
    });
  });

  describe("a request that changes nothing", () => {
    const at = new Date(NOW).toISOString();
    it.each([
      ["60 seconds old", request(ID, 60)],
      ["from the future", request(ID, -60)],
      ["not JSON", "{"],
      ["not an object", "null"],
      ["without a ticket", JSON.stringify({ at })],
      ["with a ticket that is not a text", JSON.stringify({ ticket: 7, at })],
      ["without a time", JSON.stringify({ ticket: ID })],
      ["with a time that is not ISO", JSON.stringify({ ticket: ID, at: "Dec 30 2026 14:00 UTC" })],
      ["with a time without an offset", JSON.stringify({ ticket: ID, at: "2026-12-30T14:00:00" })],
      ["with a prefix shorter than 6", request(ID.slice(0, 5))],
      ["for an unknown Ticket", request("ffffffff-0000-4000-8000-000000000009")],
    ])("%s: selects nothing and leaves the file", async (_name, text) => {
      const h = harness();
      await h.send({ command: "ready" });

      await h.openRequest.write("/repo", text);
      await h.send({ command: "ready" });

      expect(gotos(h)).toEqual([]);
      expect(h.openRequest.text("/repo")).toBe(text);
      expect(h.notifications()).toEqual([]);
    });

    it("ignores a request that grew old while the panel was closed", async () => {
      const h = harness();
      await h.send({ command: "ready" });
      await h.openRequest.write("/repo", request(ID)); // no page is there to answer
      h.posted.length = 0;
      vi.setSystemTime(NOW + 60_000);

      await h.send({ command: "ready" });

      expect(gotos(h)).toEqual([]);
    });

    it("ignores a prefix that two Tickets share", async () => {
      const twin = { ...FIRST, id: `${ID.slice(0, 8)}-ffff-4000-8000-000000000003` };
      const h = harness({ script: (inv) => (inv.args[0] === "list" ? ok(JSON.stringify([FIRST, twin])) : script(inv)) });
      await h.send({ command: "ready" });

      await h.openRequest.write("/repo", request(ID.slice(0, 8)));

      expect(gotos(h)).toEqual([]);
    });
  });

  it("stops watching when the plugin shuts down or the workspace has no Root", async () => {
    const h = harness();
    await h.send({ command: "ready" });
    expect(h.openRequest.watched()).toEqual(["/repo"]);
    h.git.closeRepository("/repo");
    await h.idle();
    expect(h.openRequest.watched()).toEqual([]);

    h.git.openRepository("/repo");
    await h.idle();
    h.dispose();
    expect(h.openRequest.watched()).toEqual([]);
  });
});

describe("openRequestFile on a real repository", () => {
  let dir: string;
  let watcher: { dispose(): void } | undefined;
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, stdio: "pipe" });

  beforeEach(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), "ticgit-open-")));
    git("init", "-q", "main");
  });
  afterEach(async () => {
    watcher?.dispose();
    watcher = undefined;
    await rm(dir, { recursive: true, force: true });
  });

  it("is ticgit-ui/open.json in the common dir, also from a linked worktree", async () => {
    git("-C", "main", "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "x");
    git("-C", "main", "worktree", "add", "-q", "../linked");
    await mkdir(join(dir, "main/.git/ticgit-ui"));
    await writeFile(join(dir, "main/.git/ticgit-ui/open.json"), "hello");

    expect(await (await openRequestFile(join(dir, "linked")))!.read()).toBe("hello");
    expect(await (await openRequestFile(join(dir, "main")))!.read()).toBe("hello");
  });

  it("deletes the request it was given, and keeps a newer one", async () => {
    const path = join(dir, "main/.git/ticgit-ui/open.json");
    const file = (await openRequestFile(join(dir, "main")))!;
    expect(await file.read()).toBeNull();
    await file.remove("old");
    await mkdir(join(dir, "main/.git/ticgit-ui"));
    await writeFile(path, "new");

    await file.remove("old");
    expect(await readFile(path, "utf8")).toBe("new");
    await file.remove("new");
    expect(await file.read()).toBeNull();
  });

  it("hears a request when the folder does not exist yet, and a later one renamed into place", async () => {
    const file = (await openRequestFile(join(dir, "main")))!;
    let seen: string | null = null;
    watcher = file.watch(() => void file.read().then((text) => (seen = text)));

    await mkdir(join(dir, "main/.git/ticgit-ui"));
    await writeFile(join(dir, "main/.git/ticgit-ui/open.json"), "one");
    await vi.waitFor(() => expect(seen).toBe("one"));

    await writeFile(join(dir, "main/.git/ticgit-ui/tmp"), "two");
    await rename(join(dir, "main/.git/ticgit-ui/tmp"), join(dir, "main/.git/ticgit-ui/open.json"));
    await vi.waitFor(() => expect(seen).toBe("two"));
  });

  it("is null outside a repository", async () => {
    expect(await openRequestFile(join(dir, "missing"))).toBeNull();
  });
});
