import type { SyncResult } from "../cli/types";

/** A calm, actionable notification text; the host joins it into one native message. */
export interface Message {
  title: string;
  body: string;
}

/**
 * Maps a failed per-ticket write and its raw `ti` message to friendly text, or
 * null to fall back to the generic error. Matches the message rather than the
 * operation, so every write path benefits. Pure.
 */
export function writeErrorText(rawMessage: string): Message | null {
  const m = rawMessage.toLowerCase();
  if (m.includes("is ambiguous"))
    return {
      title: "Ambiguous ticket id",
      body: "That id prefix matches more than one ticket. Use more characters to identify a single ticket, then retry.",
    };
  if (m.includes("matches no ticket"))
    return { title: "Ticket not found", body: "No ticket matches that id. It may have been removed; refresh and try again." };
  if (m.includes("invalid ticket state"))
    return { title: "Not a valid state", body: "That state isn't recognized by TicGit. Pick one of the offered states and retry." };
  if (m.includes("for '[points]'") || m.includes("invalid digit"))
    return { title: "Points must be a whole number", body: "Points takes a whole number (e.g. 3). Enter a number and retry." };
  if (m.includes("cannot close")) // ticket `4f1eae`: open sub-issues or dependencies block a close
    return {
      title: "Can't close yet",
      body: "This ticket still has open sub-issues or dependencies. Close or resolve those first, then retry (or force-close from the CLI with `ti close --force`).",
    };
  return null;
}

/** The labelled operations: the writes whose outcome gets friendly text. Unlabelled writes (assign, state, ...) are plain. */
export type OperationLabel = "close" | "checkout" | "sync" | "push" | "importGh" | "importLinear" | "saveView" | "deleteView" | "init";

/** What one labelled operation says: on success, and (optionally) when it fails in an operation-specific way. */
interface OperationTexts {
  success: Message;
  failure?: Message;
}

/** The one place a new labelled operation is described; the record type makes a missing entry a compile error. */
const operations: Record<OperationLabel, OperationTexts> = {
  close: { success: { title: "Ticket closed", body: "Ticket state was set to resolved." } },
  checkout: { success: { title: "Ticket checked out", body: "Later `ti` commands in a terminal now default to it." } },
  sync: { success: { title: "Sync complete", body: "Ticket metadata is in sync with the remote." } },
  push: { success: { title: "Push complete", body: "Local ticket changes were pushed to the remote." } },
  importGh: {
    success: { title: "Import complete", body: "Finished importing issues from GitHub." },
    failure: {
      title: "GitHub import unavailable",
      body: "GitHub import needs the `gh` CLI installed and authenticated, and a GitHub repo. Install/auth gh, then retry.",
    },
  },
  importLinear: { // ticket `e1d31f`
    success: { title: "Import complete", body: "Finished importing issues from Linear." },
    failure: {
      title: "Linear import unavailable",
      body: "Linear import needs a Linear API token in the environment and a valid team key. Set it up, then retry (leave the team blank to list available teams).",
    },
  },
  saveView: { success: { title: "View saved", body: "Saved the current filters as a view." } },
  deleteView: { success: { title: "View deleted", body: "Removed the saved view." } },
  init: {
    success: { title: "Repository initialized", body: "This repo is now tracking tickets with TicGit." },
    failure: {
      title: "Couldn't initialize TicGit",
      body: "`ti init` failed. Make sure this folder is a git repository, then retry.",
    },
  },
};

/**
 * Maps a failed sync, push or import (by its operation label) and its raw `ti`
 * message to friendly text, or null to fall back to the per-ticket mappers and
 * then the generic error. Pure. Ported from the JetBrains `SyncErrorText`
 * (ticket `d872f6`).
 */
export function syncErrorText(label: OperationLabel | undefined, rawMessage: string): Message | null {
  if (rawMessage.toLowerCase().includes("no metadata remotes configured"))
    return {
      title: "No sync remote configured",
      body: "TicGit has no git-meta remote to sync with. Run `ti init` in this repo (with a git remote configured) to enable ticket sync, then retry.",
    };
  if (label === "sync" || label === "push") {
    const raw = rawMessage.toLowerCase();
    // ticket `534284`: `ti` fails these loudly since 0.4.1 instead of reporting success.
    if (raw.includes("rejected as non-fast-forward"))
      return {
        title: "Another clone pushed first",
        body: "Ticket changes kept arriving on the remote while TicGit was pushing, so it gave up. Nothing was lost locally. Run Sync again.",
      };
    if (raw.includes("failed `ti verify`"))
      return {
        title: "Ticket data failed verification",
        body: "TicGit refused to push because the local ticket store failed `ti verify`. Run `ti reindex` in a terminal, then retry. Open Output for the details.",
      };
  }
  return (label && operations[label].failure) || null;
}

/**
 * Success text for a completed operation, or null for one whose effect is
 * already visible in the UI (assign, state, ...) and needs no notification. Pure.
 */
export function successText(label: OperationLabel | undefined): Message | null {
  return label ? operations[label].success : null;
}

/**
 * What a labelled operation reports beyond its fixed success text: a replacement `message`, and
 * `log` text for the TicGit Output channel (which earns the toast an Open Output action).
 */
export interface Outcome {
  message?: Message;
  log?: string;
}

const RETRIED = "The remote changed during the push, so TicGit merged and retried.";

/**
 * The outcome of a sync or push from what `ti ... --json` said (ticket `0352e0`). Info, never a
 * warning: a retry means the push succeeded. A sync that pulled tickets appends the counts and
 * logs their titles; a push has nothing pulled to count. Null (unreadable output) or a quiet
 * result leaves the fixed text. Pure.
 */
export function syncOutcome(label: Extract<OperationLabel, "sync" | "push">, result: SyncResult | null): Outcome {
  if (!result) return {};
  const base = operations[label].success;
  const sentences: string[] = [];
  const lines: string[] = [];
  // A push has no pull: whatever lists its output carried, only a sync counts them.
  const pulled = label === "sync" ? result.pulled : [];
  const updated = label === "sync" ? result.updated : [];
  if (pulled.length > 0 || updated.length > 0) {
    sentences.push(`${pulled.length} new, ${updated.length} updated ticket(s).`);
    for (const [kind, refs] of [["new", pulled], ["updated", updated]] as const) {
      for (const r of refs) lines.push(`  ${kind.padEnd(7)}  ${r.id.slice(0, 6)}  ${r.title}`);
    }
  }
  if (result.pushRetries > 0) sentences.push(RETRIED);
  if (sentences.length === 0) return {};
  const outcome: Outcome = { message: { title: base.title, body: [base.body, ...sentences].join(" ") } };
  if (lines.length > 0) outcome.log = `ti ${label}: ${sentences[0]}\n${lines.join("\n")}\n`;
  return outcome;
}

export const messageText = (m: Message): string => `TicGit: ${m.title}. ${m.body}`;
