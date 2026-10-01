import { countOpen } from "../cli/types";
import type { TicgitState } from "../service/state";

/**
 * The status bar item's text (ticket `4e03a0`), or null when the item should be hidden:
 * no Root, Git disabled and Restricted Mode all clear the active Root. The count reads
 * Status (CONTEXT.md), never State. Beyond the JetBrains widget, a first load and a failed
 * load get their own text, since a count of 0 would be wrong for both.
 */
export function statusText(state: TicgitState): string | null {
  if (state.activeRoot === null) return null;
  if (state.binaryMissing) return "ti not found";
  if (!state.initialized) return "not initialized";
  if (state.error) return "ti error";
  if (state.loading && state.tickets.length === 0) return "loading…";
  return `${countOpen(state.tickets)} open`;
}
