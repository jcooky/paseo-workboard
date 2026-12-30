// Adapted from Progress 1.24.1, progress/shared/dashboard.ts (Steve Castaneda, MIT).
export type Ticket = {
  id: string;
  status: "not_started" | "working" | "blocked" | "done" | "skipped";
  progress?: { percent?: number };
  waitingFor?: string;
};
export function progress(tickets: Ticket[]) {
  const counted = tickets.filter((ticket) => ticket.status !== "skipped");
  // A ticket not done yet counts with the share its job reports done.
  const reported = (ticket: Ticket) => (ticket.progress?.percent ?? 0) / 100;
  const done = counted.reduce((sum, ticket) => sum + (ticket.status === "done" ? 1 : reported(ticket)), 0);
  const percent = counted.length ? Math.round((done / counted.length) * 100) : 0;
  return {
    // 100% only once every ticket is done, whatever the reports round to.
    percent: counted.every((ticket) => ticket.status === "done") ? percent : Math.min(percent, 99),
    segments: counted.map((ticket) => ({
      id: ticket.id,
      status: ticket.status,
      waiting: Boolean(ticket.waitingFor),
      ...(ticket.progress?.percent !== undefined ? { reported: reported(ticket) } : {}),
    })),
  };
}
