import { syncOutcome } from "../service/messages";
import type { TicgitService } from "../service/ticgitService";

/** The ti operations behind both the page's messages and the palette commands (ticket `4e03a0`). */
export const tiOperations = {
  // Labelled so failures and successes get friendly text (ticket `d872f6`).
  // Sync and push report what they did (ticket `0352e0`).
  sync: (s: TicgitService) => s.mutate("sync", async (c) => syncOutcome("sync", await c.sync())),
  push: (s: TicgitService) => s.mutate("push", async (c) => syncOutcome("push", await c.push())),
  importGh: (s: TicgitService) => s.mutate("importGh", (c) => c.importGh()),
} as const;

/** What the Command Palette, the view title toolbar and the status bar can ask of the host. */
export type HostCommand = keyof typeof tiOperations | "refresh" | "newTicket" | "nextTicket" | "reloadView";
