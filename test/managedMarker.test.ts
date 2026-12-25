import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkAllowed, MARKER_FILE, ManagedRefusal, parseMarker, readMarker, unmanaged, type Managed } from "../src/cli/managedMarker";

const marker = (managed: unknown) => JSON.stringify({ managed });

describe("parseMarker (ticket 665659)", () => {
  it("reads every field, and defaults allow and url", () => {
    expect(parseMarker(marker({ by: "planner", message: "Use planner.", allow: ["comment", "tag"], url: "https://example.com" }))).toEqual({
      managed: { by: "planner", message: "Use planner.", allow: ["comment", "tag"], url: "https://example.com" },
      problem: null,
    });
    expect(parseMarker(marker({ by: "planner", message: "Use planner.", later: 1 })).managed).toEqual({
      by: "planner", message: "Use planner.", allow: [], url: null,
    });
  });

  it("takes a file without a managed key as an ordinary Root", () => {
    expect(parseMarker("{}")).toEqual(unmanaged);
  });

  it.each([
    ["{", "not valid JSON"],
    ["[]", "not a JSON object"],
    [marker("planner"), "`managed` is not an object"],
    [marker({ message: "m" }), "`managed.by`"],
    [marker({ by: "planner", message: " " }), "`managed.message`"],
    [marker({ by: "planner", message: "m", allow: "comment" }), "`managed.allow`"],
    [marker({ by: "planner", message: "m", allow: [1] }), "`managed.allow`"],
    [marker({ by: "planner", message: "m", url: 1 }), "`managed.url`"],
  ])("leaves the Root unmanaged and says why for %s", (text, problem) => {
    const reading = parseMarker(text);
    expect(reading.managed).toBeNull();
    expect(reading.problem).toContain(problem);
  });
});

describe("readMarker", () => {
  let root: string;
  beforeEach(async () => void (root = await mkdtemp(join(tmpdir(), "ticgit-marker-"))));
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("reads the file at the Root", async () => {
    await writeFile(join(root, MARKER_FILE), marker({ by: "planner", message: "m" }));
    expect((await readMarker(root)).managed?.by).toBe("planner");
  });

  it("takes a missing file as an ordinary Root, and one it cannot read as a problem", async () => {
    expect(await readMarker(root)).toEqual(unmanaged);
    await mkdir(join(root, MARKER_FILE));
    expect((await readMarker(root)).problem).toBeTruthy();
  });
});

describe("checkAllowed", () => {
  const managed: Managed = { by: "planner", message: "Use planner.", allow: ["comment"], url: "https://example.com" };

  it.each([
    ["list", "--all"], ["show", "a1"], ["history"], ["stats", "--json"], ["views"], ["users"], ["users", "--json"],
    ["writeup", "list"], ["writeup", "show", "w1"], ["review", "list"], ["review", "show"], ["init"], ["comment", "--ticket", "a1"],
  ])("allows `ti %s %s`", (...args) => {
    expect(() => checkAllowed(managed, args.filter((a) => a !== undefined))).not.toThrow();
  });

  it.each([
    ["state", "review"], ["close", "a1"], ["delete", "-y"], ["new", "--file"], ["checkout", "a1"], ["next", "--json"], ["subissue", "a1"],
    ["tag", "--ticket"], ["edit", "a1"], ["sync", "--json"], ["push", "--json"], ["import", "gh"], ["views", "save"], ["users", "add"],
    ["writeup", "promote"], ["review", "approve"], ["a-later-command", ""],
  ])("refuses `ti %s %s` with the message and the url", (...args) => {
    expect(() => checkAllowed(managed, args)).toThrow(new ManagedRefusal(managed));
    expect(new ManagedRefusal(managed).message).toBe("Use planner. See https://example.com");
  });

  it("allows everything on an ordinary Root", () => {
    expect(() => checkAllowed(null, ["state", "review"])).not.toThrow();
  });
});
