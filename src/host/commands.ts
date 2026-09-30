import type { TicgitService } from "../service/ticgitService";

/** What the Command Palette, the view title toolbar and the status bar can ask of the host. */
export type HostCommand = "refresh" | "sync" | "push" | "importGh" | "newTicket" | "reloadView";

/** The ti operations behind both the page's messages and the palette commands (ticket `4e03a0`). */
export const tiOperations = {
  refresh: (s: TicgitService) => s.refresh(),
  // Labelled so failures and successes get friendly text (ticket `d872f6`).
  sync: (s: TicgitService) => s.mutate("sync", (c) => c.sync()),
  push: (s: TicgitService) => s.mutate("push", (c) => c.push()),
  importGh: (s: TicgitService) => s.mutate("importGh", (c) => c.importGh()),
} as const;
