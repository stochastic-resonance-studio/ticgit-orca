import type { BatchChanges } from "../cli/batchEdit";
import type { NewTicket, ViewFilters } from "../cli/ticgitClient";

/**
 * Everything the page can ask of the host, validated and normalised (ids and values trimmed as
 * each command needs them). Anything else the page posts is not a message: `parseInbound` yields null.
 */
export type InboundMessage =
  | { command: "ready" } // page booted
  | { command: "refresh" }
  | { command: "next" }
  | { command: "reloadView" } // the error state's Reload button (ticket `4e03a0`)
  | { command: "focus" } // the page regained focus (bridge.js)
  | { command: "copyId"; id: string } // ticket `b31e9a`
  | { command: "history"; id: string } // ticket `6c4b6d`
  | { command: "show"; id: string }
  | { command: "closeDetail" }
  | { command: "setState"; id: string; state: string; confirm: string } // `confirm` is a blocked-card warning, or ""
  | { command: "close"; id: string }
  | { command: "assign"; id: string; assignee: string | null } // null clears the assignee
  | { command: "setPoints"; id: string; points: string }
  | { command: "comment"; id: string; text: string }
  | { command: "setCode"; id: string; code: string } // ticket `89bcec`
  | { command: "setMeta"; id: string; field: string; value: string } // ticket `89bcec`
  | { command: "checkout"; id: string }
  | { command: "setParent"; id: string; parent: string | null } // null un-parents
  | { command: "addDep"; id: string; dep: string }
  | { command: "removeDep"; id: string; dep: string }
  | { command: "create"; ticket: NewTicket }
  | { command: "editBatch"; id: string; changes: BatchChanges }
  | { command: "saveView"; name: string; filters: ViewFilters }
  | { command: "deleteView"; name: string }
  | { command: "init" }
  | { command: "sync" }
  | { command: "push" }
  | { command: "importGh"; repo: string | null } // ticket `e1d31f`
  | { command: "importLinear"; team: string | null; limit: number | null } // ticket `e1d31f`
  | { command: "setRoot"; root: string }
  | { command: "stats" } // ticket `d449a1`
  | { command: "usersList" } // ticket `b77885`
  | { command: "usersAdd"; nick: string; email: string } // ticket `b77885`
  | { command: "usersRemove"; nick: string; email: string | null } // ticket `b77885`
  | { command: "writeupList"; all: boolean } // ticket `b4c4f4`
  | { command: "writeupShow"; id: string } // ticket `b4c4f4`
  | { command: "writeupNew"; title: string; body: string; tags: string[] } // ticket `b4c4f4`
  | { command: "writeupEdit"; id: string; body: string } // ticket `b4c4f4`
  | { command: "writeupPromote"; id: string } // ticket `b4c4f4`
  | { command: "writeupClose"; id: string } // ticket `b4c4f4`
  | { command: "writeupLink"; writeup: string; ticket: string } // ticket `b4c4f4`
  | { command: "writeupUnlink"; writeup: string; ticket: string } // ticket `b4c4f4`
  | { command: "reviewList"; all: boolean } // ticket `7d6ec6`
  | { command: "reviewShow"; review: string | null } // ticket `7d6ec6`
  | { command: "reviewUpdate"; review: string | null } // ticket `7d6ec6`
  | { command: "reviewNew"; ticket: string | null; title: string | null; reviewers: string[] } // ticket `7d6ec6`
  | { command: "reviewAddReviewer"; review: string; email: string } // ticket `7d6ec6`
  | { command: "reviewComment"; review: string; body: string } // ticket `7d6ec6`
  | { command: "reviewRequestChanges"; review: string; body: string } // ticket `7d6ec6`
  | { command: "reviewApprove"; review: string } // ticket `7d6ec6`
  | { command: "openGitSetting" }
  | { command: "openTiSetting" }
  | { command: "manageTrust" };

const isString = (v: unknown): v is string => typeof v === "string";
const stringOrEmpty = (v: unknown): string => (isString(v) ? v : "");
const trimmed = (v: unknown): string => stringOrEmpty(v).trim();
const stringList = (v: unknown): string[] => {
  if (Array.isArray(v)) {
    return v.filter((s): s is string => typeof s === "string").map((s) => s.trim()).filter(Boolean);
  }
  return stringOrEmpty(v)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
};
/** The trimmed string when the field is one (even blank), undefined when absent or not a string. */
const presentTrimmed = (v: unknown): string | undefined => (isString(v) ? v.trim() : undefined);

/**
 * The one validating step at the edge: a raw page message to a typed one, or null when it is
 * malformed, unknown, or lacks what its command needs (a ticket id, a non-blank value, ...). Pure.
 */
export function parseInbound(raw: unknown): InboundMessage | null {
  const f = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const id = trimmed(f.id);
  const value = stringOrEmpty(f.value);
  const val = value.trim();
  switch (f.command) {
    case "ready":
    case "refresh":
    case "next":
    case "reloadView":
    case "focus":
    case "closeDetail":
    case "init":
    case "sync":
    case "push":
    case "stats": // ticket `d449a1`
    case "usersList": // ticket `b77885`
    case "openGitSetting":
    case "openTiSetting":
    case "manageTrust":
      return { command: f.command };
    case "usersAdd": { // ticket `b77885`
      const nick = trimmed(f.nick);
      const email = trimmed(f.email);
      return nick && email ? { command: "usersAdd", nick, email } : null;
    }
    case "usersRemove": { // ticket `b77885`
      const nick = trimmed(f.nick);
      const email = trimmed(f.email) || null;
      return nick ? { command: "usersRemove", nick, email } : null;
    }
    case "writeupList": { // ticket `b4c4f4`
      const all = f.all === true || f.all === "true";
      return { command: "writeupList", all };
    }
    case "writeupShow": // ticket `b4c4f4`
      return id ? { command: "writeupShow", id } : null;
    case "writeupNew": { // ticket `b4c4f4`
      const title = trimmed(f.title);
      if (!title) return null;
      return { command: "writeupNew", title, body: stringOrEmpty(f.body), tags: stringList(f.tags) };
    }
    case "writeupEdit": { // ticket `b4c4f4`
      const body = stringOrEmpty(f.body);
      return id && body.trim() ? { command: "writeupEdit", id, body } : null;
    }
    case "writeupPromote": // ticket `b4c4f4`
      return id ? { command: "writeupPromote", id } : null;
    case "writeupClose": // ticket `b4c4f4`
      return id ? { command: "writeupClose", id } : null;
    case "writeupLink": { // ticket `b4c4f4`
      const writeup = trimmed(f.writeup);
      const ticket = trimmed(f.ticket);
      return writeup && ticket ? { command: "writeupLink", writeup, ticket } : null;
    }
    case "writeupUnlink": { // ticket `b4c4f4`
      const writeup = trimmed(f.writeup);
      const ticket = trimmed(f.ticket);
      return writeup && ticket ? { command: "writeupUnlink", writeup, ticket } : null;
    }
    case "reviewList": // ticket `7d6ec6`
      return { command: "reviewList", all: f.all === true || f.all === "true" };
    case "reviewShow": // ticket `7d6ec6`
      return { command: "reviewShow", review: trimmed(f.review) || null };
    case "reviewUpdate": // ticket `7d6ec6`
      return { command: "reviewUpdate", review: trimmed(f.review) || null };
    case "reviewNew": // ticket `7d6ec6`
      return {
        command: "reviewNew",
        ticket: trimmed(f.ticket) || null,
        title: trimmed(f.title) || null,
        reviewers: stringList(f.reviewers),
      };
    case "reviewAddReviewer": { // ticket `7d6ec6`
      const review = trimmed(f.review);
      const email = trimmed(f.email);
      return review && email ? { command: "reviewAddReviewer", review, email } : null;
    }
    case "reviewComment": { // ticket `7d6ec6`
      const review = trimmed(f.review);
      const body = trimmed(f.body);
      return review && body ? { command: "reviewComment", review, body } : null;
    }
    case "reviewRequestChanges": { // ticket `7d6ec6`
      const review = trimmed(f.review);
      const body = trimmed(f.body);
      return review && body ? { command: "reviewRequestChanges", review, body } : null;
    }
    case "reviewApprove": { // ticket `7d6ec6`
      const review = trimmed(f.review);
      return review ? { command: "reviewApprove", review } : null;
    }
    case "importGh": // ticket `e1d31f`
      return { command: "importGh", repo: trimmed(f.repo) || null };
    case "importLinear": { // ticket `e1d31f`
      const rawLimit = typeof f.limit === "number" ? f.limit : Number(trimmed(f.limit));
      const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? rawLimit : null;
      return { command: "importLinear", team: trimmed(f.team) || null, limit };
    }
    case "copyId":
      return id ? { command: "copyId", id } : null;
    case "history": // ticket `6c4b6d`
      return id ? { command: "history", id } : null;
    case "show":
      return isString(f.id) && f.id !== "" ? { command: "show", id: f.id } : null;
    // Single-field writes: each needs a ticket id; the value-carrying ones
    // also need a non-blank value (assign's blank value clears the assignee).
    case "setState":
      return id && val ? { command: "setState", id, state: val, confirm: trimmed(f.confirm) } : null;
    case "assign":
      return id ? { command: "assign", id, assignee: val || null } : null;
    case "setPoints":
      return id && val ? { command: "setPoints", id, points: val } : null;
    case "comment":
      return id && val ? { command: "comment", id, text: value } : null;
    case "setCode": {
      const code = stringOrEmpty(f.code ?? f.value).trim();
      return id ? { command: "setCode", id, code } : null;
    }
    case "setMeta": {
      const field = trimmed(f.field);
      return id && field ? { command: "setMeta", id, field, value } : null;
    }
    case "checkout":
      return id ? { command: "checkout", id } : null;
    case "close":
      return id ? { command: "close", id } : null;
    // `value` is the other Ticket of a Sub-issue or Dependency link (ticket `7ec184`); a
    // blank parent un-parents, while a dependency needs one.
    case "setParent":
      return id ? { command: "setParent", id, parent: val || null } : null;
    case "addDep":
    case "removeDep":
      return id && val ? { command: f.command, id, dep: val } : null;
    case "create": {
      // The form rejects a blank title itself; a message that slips past is dropped.
      const title = trimmed(f.title);
      if (!title) return null;
      const ticket = {
        title,
        description: trimmed(f.description),
        tags: stringList(f.tags),
        assigned: trimmed(f.assigned),
        parent: trimmed(f.parent),
      };
      return { command: "create", ticket };
    }
    case "editBatch": {
      if (!id) return null;
      const changes: BatchChanges = {
        title: isString(f.title) ? f.title : undefined,
        description: isString(f.description) ? f.description : undefined,
        state: trimmed(f.state),
        assigned: presentTrimmed(f.assigned),
        points: trimmed(f.points),
        priority: presentTrimmed(f.priority),
        milestone: trimmed(f.milestone),
        tagsAdd: stringList(f.tagsAdd),
        tagsRemove: stringList(f.tagsRemove),
      };
      return { command: "editBatch", id, changes };
    }
    case "saveView": {
      // Only the dimensions `ti list` can round-trip; the page drops the rest.
      const name = trimmed(f.name);
      if (!name) return null;
      const filters = { status: trimmed(f.status), tag: trimmed(f.tag), assigned: trimmed(f.assigned), order: trimmed(f.order) };
      return { command: "saveView", name, filters };
    }
    case "deleteView":
      return val ? { command: "deleteView", name: val } : null;
    case "setRoot":
      return isString(f.root) ? { command: "setRoot", root: f.root } : null;
    default:
      return null;
  }
}
