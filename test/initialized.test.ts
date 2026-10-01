import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isInitialized } from "../src/cli/initialized";

describe("isInitialized", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "ticgit-init-test-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("returns true when .git directory contains git-meta.sqlite", async () => {
    const gitDir = join(tempDir, ".git");
    await mkdir(gitDir, { recursive: true });
    await writeFile(join(gitDir, "git-meta.sqlite"), "");
    expect(await isInitialized(tempDir)).toBe(true);
  });

  it("returns false when .git directory lacks git-meta.sqlite", async () => {
    const gitDir = join(tempDir, ".git");
    await mkdir(gitDir, { recursive: true });
    expect(await isInitialized(tempDir)).toBe(false);
  });

  it("returns false when no .git exists at all", async () => {
    expect(await isInitialized(tempDir)).toBe(false);
  });

  it("returns true for .git file with absolute gitdir: pointing to a dir with git-meta.sqlite", async () => {
    const realGitDir = join(tempDir, "real-git-dir");
    await mkdir(realGitDir, { recursive: true });
    await writeFile(join(realGitDir, "git-meta.sqlite"), "");
    await writeFile(join(tempDir, ".git"), `gitdir: ${realGitDir}\n`);
    expect(await isInitialized(tempDir)).toBe(true);
  });

  it("returns true for .git file with relative gitdir: pointing to a dir with git-meta.sqlite", async () => {
    const realGitDir = join(tempDir, "real-git-dir");
    await mkdir(realGitDir, { recursive: true });
    await writeFile(join(realGitDir, "git-meta.sqlite"), "");
    await writeFile(join(tempDir, ".git"), "gitdir: real-git-dir\n");
    expect(await isInitialized(tempDir)).toBe(true);
  });

  it("returns false for .git file pointing at a missing directory", async () => {
    await writeFile(join(tempDir, ".git"), "gitdir: non-existent-dir\n");
    expect(await isInitialized(tempDir)).toBe(false);
  });

  it("returns true for linked worktree layout with relative commondir", async () => {
    // main repo layout:
    // tempDir/main/.git/git-meta.sqlite
    // tempDir/main/.git/worktrees/wt/commondir -> "../.."
    // tempDir/worktree/.git -> "gitdir: <tempDir>/main/.git/worktrees/wt"
    const mainDotGit = join(tempDir, "main", ".git");
    const wtGitDir = join(mainDotGit, "worktrees", "wt");
    const wtDir = join(tempDir, "worktree");

    await mkdir(wtGitDir, { recursive: true });
    await mkdir(wtDir, { recursive: true });
    await writeFile(join(mainDotGit, "git-meta.sqlite"), "");
    await writeFile(join(wtGitDir, "commondir"), "../..\n");
    await writeFile(join(wtDir, ".git"), `gitdir: ${wtGitDir}\n`);

    expect(await isInitialized(wtDir)).toBe(true);
  });

  it("returns true for linked worktree layout with absolute commondir", async () => {
    const mainDotGit = join(tempDir, "main", ".git");
    const wtGitDir = join(mainDotGit, "worktrees", "wt");
    const wtDir = join(tempDir, "worktree");

    await mkdir(wtGitDir, { recursive: true });
    await mkdir(wtDir, { recursive: true });
    await writeFile(join(mainDotGit, "git-meta.sqlite"), "");
    await writeFile(join(wtGitDir, "commondir"), `${mainDotGit}\n`);
    await writeFile(join(wtDir, ".git"), `gitdir: ${wtGitDir}\n`);

    expect(await isInitialized(wtDir)).toBe(true);
  });

  it("returns false for linked worktree layout when git-meta.sqlite is missing", async () => {
    const mainDotGit = join(tempDir, "main", ".git");
    const wtGitDir = join(mainDotGit, "worktrees", "wt");
    const wtDir = join(tempDir, "worktree");

    await mkdir(wtGitDir, { recursive: true });
    await mkdir(wtDir, { recursive: true });
    await writeFile(join(wtGitDir, "commondir"), "../..\n");
    await writeFile(join(wtDir, ".git"), `gitdir: ${wtGitDir}\n`);

    expect(await isInitialized(wtDir)).toBe(false);
  });

  it("falls back to the git dir when commondir file is empty", async () => {
    const gitDir = join(tempDir, ".git");
    await mkdir(gitDir, { recursive: true });
    await writeFile(join(gitDir, "commondir"), "   \n");
    await writeFile(join(gitDir, "git-meta.sqlite"), "");

    expect(await isInitialized(tempDir)).toBe(true);
  });
});
