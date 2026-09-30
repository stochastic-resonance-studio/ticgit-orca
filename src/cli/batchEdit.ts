import type { TicgitClient } from "./ticgitClient";

/** The fields of a Ticket edit; a key left undefined is absent. */
export interface BatchChanges {
  title?: string;
  description?: string;
  state?: string;
  assigned?: string;
  points?: string;
  priority?: string;
  milestone?: string;
  tagsAdd?: string[];
  tagsRemove?: string[];
}

/**
 * Builds one write applying every present field change to a Ticket in a fixed
 * order: title and description (one `edit`), state, assigned, points, priority,
 * milestone, then tag adds and removes (one `tag` each, since `ti` refuses both in one call). An absent key makes no CLI
 * call. Blank `assigned` and `priority` clear the field; a blank state, points
 * or milestone is treated as absent, since `ti` would only reject it. The
 * first failing call stops the batch. Returns null when there is nothing to
 * run: no change, or a title/description change with a blank
 * title (`edit` rewrites both, so the title is required).
 */
export function batchEditOp(id: string, ch: BatchChanges): ((c: TicgitClient) => Promise<void>) | null {
  const editsBody = ch.title !== undefined || ch.description !== undefined;
  const title = (ch.title ?? "").trim();
  if (editsBody && !title) return null;
  const state = (ch.state ?? "").trim();
  const points = (ch.points ?? "").trim();
  const milestone = (ch.milestone ?? "").trim();
  const add = ch.tagsAdd ?? [];
  const remove = ch.tagsRemove ?? [];
  const assigned = ch.assigned?.trim() ?? null;
  const priority = ch.priority?.trim() ?? null;
  const steps: Array<(c: TicgitClient) => Promise<void>> = [];
  if (editsBody) steps.push((c) => c.edit(id, title, (ch.description ?? "").trim()));
  if (state) steps.push((c) => c.setState(id, state));
  if (assigned !== null) steps.push((c) => c.assign(id, assigned || null));
  if (points) steps.push((c) => c.setPoints(id, points));
  if (priority !== null) steps.push((c) => c.setPriority(id, priority));
  if (milestone) steps.push((c) => c.setMilestone(id, milestone));
  if (add.length || remove.length) steps.push((c) => c.tag(id, add, remove));
  if (steps.length === 0) return null;
  return async (c) => {
    for (const step of steps) await step(c);
  };
}
