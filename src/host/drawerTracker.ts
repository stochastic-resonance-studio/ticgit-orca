import type { TicgitService } from "../service/ticgitService";
import { detailMessage } from "./wireState";

/**
 * The open drawer of one page: which Ticket in which Root, plus a sequence number so a slow
 * `show` never overwrites a newer one (or lands after the drawer closed). It follows every
 * completed reload of the service while open.
 */
export function createDrawerTracker(service: TicgitService, post: (message: unknown) => void, onWork: (p: Promise<unknown>) => void) {
  let drawer: { id: string; root: string | null } | null = null;
  let seq = 0;
  let seenTickets = service.state.tickets;

  const fetchDetail = async () => {
    if (drawer === null) return;
    const mine = ++seq;
    const ticket = await service.show(drawer.id);
    if (mine === seq && drawer !== null) post(detailMessage(ticket));
  };

  return {
    /** Opens (or switches) the drawer on a Ticket of the active Root. */
    open(id: string) {
      drawer = { id, root: service.state.activeRoot };
      onWork(fetchDetail());
    },
    /** Closes the drawer and drops any fetch still in flight. */
    close() {
      drawer = null;
      seq++;
    },
    /** Call on every service change: re-fetches once per completed load, never for intermediate states. */
    onStateChange() {
      const { tickets, loading, activeRoot } = service.state;
      if (tickets === seenTickets || loading) return;
      seenTickets = tickets;
      if (drawer !== null && drawer.root === null) drawer.root = activeRoot; // shown before the first load
      if (drawer !== null && drawer.root !== activeRoot) drawer = null; // another Root: the Ticket is gone
      else onWork(fetchDetail());
    },
  };
}

export type DrawerTracker = ReturnType<typeof createDrawerTracker>;
