import type { TicgitClient } from "../cli/ticgitClient";
import { flag, stringList, stringOrEmpty, trimmed } from "./fields";
import type { RunResult, TicgitService } from "../service/ticgitService";
import type { WebviewPort } from "./webviewPort";
import { type PanelView, reviewMessage, usersMessage, writeupMessage } from "./wireState";

/**
 * The overflow-menu panels that read and write through `ti` (users ticket `b77885`, writeups
 * ticket `b4c4f4`, reviews ticket `7d6ec6`): each command's shape, its parsing and its
 * dispatch live here, so adding or changing one touches one file. `all` is the panel's
 * "include closed" toggle: a write answers with the same list the page is showing.
 */
export type PanelMessage =
  | { command: "usersList" }
  | { command: "usersAdd"; nick: string; email: string }
  | { command: "usersRemove"; nick: string; email: string | null }
  | { command: "writeupList"; all: boolean }
  | { command: "writeupShow"; id: string; all: boolean }
  | { command: "writeupNew"; title: string; body: string; tags: string[]; all: boolean }
  | { command: "writeupEdit"; id: string; body: string; all: boolean }
  | { command: "writeupPromote"; id: string; all: boolean }
  | { command: "writeupClose"; id: string; all: boolean }
  | { command: "writeupLink" | "writeupUnlink"; writeup: string; ticket: string; all: boolean }
  | { command: "reviewList"; all: boolean }
  | { command: "reviewShow"; review: string | null }
  | { command: "reviewUpdate"; review: string | null }
  | { command: "reviewNew"; ticket: string | null; title: string | null; reviewers: string[]; all: boolean }
  | { command: "reviewAddReviewer"; review: string; email: string }
  | { command: "reviewComment" | "reviewRequestChanges"; review: string; body: string }
  | { command: "reviewApprove"; review: string };

const panelCommands: ReadonlySet<string> = new Set<PanelMessage["command"]>([
  "usersList", "usersAdd", "usersRemove",
  "writeupList", "writeupShow", "writeupNew", "writeupEdit", "writeupPromote", "writeupClose", "writeupLink", "writeupUnlink",
  "reviewList", "reviewShow", "reviewUpdate", "reviewNew", "reviewAddReviewer", "reviewComment", "reviewRequestChanges", "reviewApprove",
]);

export const isPanelMessage = (msg: { command: string }): msg is PanelMessage => panelCommands.has(msg.command);

type Fields = Record<string, unknown>;

/** A panel message from raw page fields, or null when the command is not a panel one or lacks what it needs. */
export function parsePanel(f: Fields): PanelMessage | null {
  const id = trimmed(f.id);
  const all = flag(f.all);
  const review = trimmed(f.review);
  switch (f.command) {
    case "usersList":
      return { command: "usersList" };
    case "usersAdd": {
      const nick = trimmed(f.nick);
      const email = trimmed(f.email);
      return nick && email ? { command: "usersAdd", nick, email } : null;
    }
    case "usersRemove": {
      const nick = trimmed(f.nick);
      return nick ? { command: "usersRemove", nick, email: trimmed(f.email) || null } : null;
    }
    case "writeupList":
      return { command: "writeupList", all };
    case "writeupShow":
    case "writeupPromote":
    case "writeupClose":
      return id ? { command: f.command, id, all } : null;
    case "writeupNew": {
      const title = trimmed(f.title);
      return title ? { command: "writeupNew", title, body: stringOrEmpty(f.body), tags: stringList(f.tags), all } : null;
    }
    case "writeupEdit": {
      const body = stringOrEmpty(f.body);
      return id && body.trim() ? { command: "writeupEdit", id, body, all } : null;
    }
    case "writeupLink":
    case "writeupUnlink": {
      const writeup = trimmed(f.writeup);
      const ticket = trimmed(f.ticket);
      return writeup && ticket ? { command: f.command, writeup, ticket, all } : null;
    }
    case "reviewList":
      return { command: "reviewList", all };
    case "reviewShow":
    case "reviewUpdate":
      return { command: f.command, review: review || null };
    case "reviewNew":
      return { command: "reviewNew", ticket: trimmed(f.ticket) || null, title: trimmed(f.title) || null, reviewers: stringList(f.reviewers), all };
    case "reviewAddReviewer": {
      const email = trimmed(f.email);
      return review && email ? { command: "reviewAddReviewer", review, email } : null;
    }
    case "reviewComment":
    case "reviewRequestChanges": {
      const body = trimmed(f.body);
      return review && body ? { command: f.command, review, body } : null;
    }
    case "reviewApprove":
      return review ? { command: "reviewApprove", review } : null;
    default:
      return null;
  }
}

/** What a panel needs to run: the service and the page to answer on. */
export interface PanelContext {
  service: TicgitService;
  webview: WebviewPort;
  onWork: (p: Promise<unknown>) => void;
}

/** Runs one panel message: one `run`, then the fresh read posted back to the page. */
export function dispatchPanel(msg: PanelMessage, { service, webview, onWork }: PanelContext): void {
  const answer = <T>(
    toMessage: (r: RunResult<T>) => object,
    op: (c: TicgitClient) => Promise<T>,
    beforeReply?: (r: RunResult<T>) => Promise<void>,
  ) =>
    onWork(
      service.run(op).then(async (r) => {
        await beforeReply?.(r);
        void webview.postMessage(toMessage(r));
      }),
    );
  /** A write followed by the read that reflects it. */
  const after = <T>(write: (c: TicgitClient) => Promise<unknown>, read: (c: TicgitClient) => Promise<T>) =>
    async (c: TicgitClient) => {
      await write(c);
      return read(c);
    };
  const writeups = (all: boolean) => (c: TicgitClient) => c.writeupList(all);
  const writeupAnswer = (kind: PanelView) => (r: RunResult<string>) => writeupMessage(kind, r);
  const reviewAnswer = (kind: PanelView) => (r: RunResult<string>) => reviewMessage(kind, r);

  switch (msg.command) {
    case "usersList":
      return answer(usersMessage, (c) => c.users());
    case "usersAdd":
      return answer(usersMessage, after((c) => c.usersAdd(msg.nick, msg.email), (c) => c.users()));
    case "usersRemove":
      return answer(usersMessage, after((c) => c.usersRemove(msg.nick, msg.email ?? undefined), (c) => c.users()));
    case "writeupList":
      return answer(writeupAnswer("list"), writeups(msg.all));
    case "writeupShow":
      return answer(writeupAnswer("show"), (c) => c.writeupShow(msg.id, msg.all));
    case "writeupNew":
      return answer(writeupAnswer("list"), after((c) => c.writeupNew(msg.title, msg.body, msg.tags), writeups(msg.all)));
    case "writeupEdit":
      return answer(writeupAnswer("show"), after((c) => c.writeupEdit(msg.id, msg.body), (c) => c.writeupShow(msg.id, msg.all)));
    case "writeupPromote": // the new Ticket must be in the list before the page hears back
      return answer(
        writeupAnswer("list"),
        after((c) => c.writeupPromote(msg.id), writeups(msg.all)),
        async (r) => {
          if (r.ok) await service.refresh();
        },
      );
    case "writeupClose":
      return answer(writeupAnswer("list"), after((c) => c.writeupClose(msg.id), writeups(msg.all)));
    case "writeupLink":
      return answer(writeupAnswer("list"), after((c) => c.writeupLink(msg.writeup, msg.ticket), writeups(msg.all)));
    case "writeupUnlink":
      return answer(writeupAnswer("list"), after((c) => c.writeupUnlink(msg.writeup, msg.ticket), writeups(msg.all)));
    case "reviewList":
      return answer(reviewAnswer("list"), (c) => c.reviewList(msg.all));
    case "reviewShow":
      return answer(reviewAnswer("show"), (c) => c.reviewShow(msg.review ?? undefined));
    case "reviewNew":
      return answer(
        reviewAnswer("list"),
        after((c) => c.reviewNew({ ticket: msg.ticket ?? undefined, title: msg.title ?? undefined, reviewers: msg.reviewers }), (c) => c.reviewList(msg.all)),
      );
    case "reviewAddReviewer":
      return answer(reviewAnswer("show"), after((c) => c.reviewAddReviewer(msg.review, msg.email), (c) => c.reviewShow(msg.review)));
    case "reviewComment":
      return answer(reviewAnswer("show"), after((c) => c.reviewComment(msg.review, msg.body), (c) => c.reviewShow(msg.review)));
    case "reviewRequestChanges":
      return answer(reviewAnswer("show"), after((c) => c.reviewRequestChanges(msg.review, msg.body), (c) => c.reviewShow(msg.review)));
    case "reviewApprove":
      return answer(reviewAnswer("show"), after((c) => c.reviewApprove(msg.review), (c) => c.reviewShow(msg.review)));
    case "reviewUpdate":
      return answer(reviewAnswer("show"), after((c) => c.reviewUpdate(msg.review ?? undefined), (c) => c.reviewShow(msg.review ?? undefined)));
  }
}
