import { matchesGlob } from "node:path";
import { describe, expect, it } from "vitest";
import { GIT_META_WATCH_GLOB } from "../src/host/gitMetaWatch";

const hits = (file: string) => matchesGlob(file, GIT_META_WATCH_GLOB);

describe("GIT_META_WATCH_GLOB", () => {
  it("fires for ticket data: the database, meta refs and packed refs", () => {
    expect(hits("git-meta.sqlite")).toBe(true);
    expect(hits("refs/meta/local/main")).toBe(true);
    expect(hits("packed-refs")).toBe(true);
  });

  it("ignores the WAL side files that every ti command, reads included, creates and deletes", () => {
    // A reload runs `ti list`, which touches these; matching them made the view reload in a loop.
    expect(hits("git-meta.sqlite-wal")).toBe(false);
    expect(hits("git-meta.sqlite-shm")).toBe(false);
    expect(hits("git-meta.sqlite-journal")).toBe(false);
  });

  it("ignores routine git activity", () => {
    for (const f of ["index", "HEAD", "index.lock", "refs/heads/main", "objects/ab/cdef"]) expect(hits(f)).toBe(false);
  });
});
