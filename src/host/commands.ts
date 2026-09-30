import type { TicgitService } from "../service/ticgitService";

/** The ti operations behind both the page's messages and the palette commands (ticket `4e03a0`). */
export const tiOperations = {
  // Labelled so failures and successes get friendly text (ticket `d872f6`).
  sync: (s: TicgitService) => s.mutate("sync", (c) => c.sync()),
  push: (s: TicgitService) => s.mutate("push", (c) => c.push()),
  importGh: (s: TicgitService) => s.mutate("importGh", (c) => c.importGh()),
} as const;

/** What the Command Palette, the view title toolbar and the status bar can ask of the host. */
export type HostCommand = keyof typeof tiOperations | "refresh" | "newTicket" | "nextTicket" | "reloadView";
