import { readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";

/**
 * Detects whether a git repo has been initialized for TicGit (ticket `692da4`).
 * Checks for the presence of `git-meta.sqlite` in the repo's common git dir.
 * Pure and read-only: never opens or reads the sqlite file.
 */
export async function isInitialized(root: string): Promise<boolean> {
  try {
    const gitDir = await resolveGitDir(root);
    if (!gitDir) return false;
    const commonDir = await resolveCommonDir(gitDir);
    const metaStats = await stat(join(commonDir, "git-meta.sqlite"));
    return metaStats.isFile();
  } catch {
    return false;
  }
}

async function resolveGitDir(root: string): Promise<string | null> {
  try {
    const dotGit = join(root, ".git");
    const st = await stat(dotGit);
    if (st.isDirectory()) {
      return dotGit;
    }
    if (st.isFile()) {
      const content = await readFile(dotGit, "utf8");
      const line = content.split(/\r?\n/).find((l) => l.startsWith("gitdir:"));
      if (!line) return null;
      const target = line.slice("gitdir:".length).trim();
      if (!target) return null;
      const resolved = resolve(root, target);
      const targetSt = await stat(resolved);
      return targetSt.isDirectory() ? resolved : null;
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveCommonDir(gitDir: string): Promise<string> {
  try {
    const commonDirFile = join(gitDir, "commondir");
    const st = await stat(commonDirFile);
    if (!st.isFile()) return gitDir;
    const content = await readFile(commonDirFile, "utf8");
    const firstLine = content.split(/\r?\n/)[0]?.trim();
    if (!firstLine) return gitDir;
    const resolved = resolve(gitDir, firstLine);
    const resolvedSt = await stat(resolved);
    return resolvedSt.isDirectory() ? resolved : gitDir;
  } catch {
    return gitDir;
  }
}
