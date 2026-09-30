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
  return null;
}

/**
 * Success text for a completed operation, or null for one whose effect is
 * already visible in the UI (assign, state, ...) and needs no notification. Pure.
 */
export function successText(label: string | undefined): Message | null {
  if (label === "checkout")
    return { title: "Ticket checked out", body: "Later `ti` commands in a terminal now default to it." };
  if (label === "saveView") return { title: "View saved", body: "Saved the current filters as a view." };
  if (label === "deleteView") return { title: "View deleted", body: "Removed the saved view." };
  return null;
}

export const messageText = (m: Message): string => `TicGit: ${m.title}. ${m.body}`;
