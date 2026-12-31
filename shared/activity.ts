import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import type { Plan, Turn } from "./journal.ts";
import type { Progress, Run } from "./protocol.ts";

export type LiveAgent = Pick<PluginAgentSnapshot, "status" | "attentionReason" | "title" | "provider">;
export type Feed = {
  items: Turn[];
  plan?: Plan;
  loading?: boolean;
  switching?: boolean;
  error?: string;
  live?: LiveAgent | null;
  action?: string;
  outcome?: "failed" | "canceled" | "completed";
};

export type Activity = {
  key: string;
  title: string;
  label: string;
  text: string;
  counts?: { done: number; total: number };
  tasks: Plan["items"];
  tone: "normal" | "live" | "warning" | "danger";
  active: boolean;
};

// Only a public activity category may leave the event handler. No paths, arguments or outputs.
export function actionName(kind: string) {
  switch (kind) {
    case "shell":
      return "Running a command";
    case "read":
      return "Reading files";
    case "edit":
    case "write":
      return "Editing files";
    case "search":
    case "fetch":
      return "Searching";
    default:
      return "Using a tool";
  }
}

export function activities(
  agents: readonly { key: string; id: string }[],
  feeds: Record<string, Feed>,
  progress: Progress[],
  runs: Run[],
): Activity[] {
  const rows: Activity[] = [];
  for (const { key, id } of agents) {
    const feed = feeds[key];
    const live = feed?.live;
    if (!live) continue;
    const turn = feed.switching ? undefined : feed.items.at(-1);
    const permission = live.attentionReason === "permission";
    const failed = live.status === "error" || feed.outcome === "failed";
    const canceled = feed.outcome === "canceled";
    const busy = live.status === "running" && !feed.outcome && !failed;
    // Old plans and checkpoints must not carry over to a new user request.
    const recent = (at: string) => !!turn?.question && Date.parse(at) >= Date.parse(turn.at);
    const note = progress.find((p) => p.author === id && recent(p.at));
    const tasks = feed.plan && recent(feed.plan.at) ? feed.plan.items : [];
    const left = tasks.filter((t) => !t.completed && t.status !== "completed");
    const step = left.find((t) => t.status === "in_progress") ?? left[0];
    const run = runs.find((r) => r.author === id && r.status === "running" && recent(r.at));
    const blocked = note?.phase === "blocked";
    const active = permission || busy;
    if (!active && !note && !tasks.length && !failed && !canceled) continue;
    const newerPlan = tasks.length && feed.plan && note && Date.parse(feed.plan.at) > Date.parse(note.at);
    const counts =
      note?.done !== undefined && note.total !== undefined && !newerPlan
        ? { done: note.done, total: note.total }
        : tasks.length
          ? { done: tasks.length - left.length, total: tasks.length }
          : undefined;
    let label = busy ? feed.action || "Working" : "Last update";
    if (permission) label = "Awaiting approval";
    else if (failed) label = "Error";
    else if (canceled) label = "Response stopped";
    else if (blocked) label = "Needs attention";
    else if (note?.phase === "finish") label = "Result";
    const reported = newerPlan && busy && !blocked && note.phase !== "finish" ? step?.text : note?.text;
    const text =
      reported ||
      (busy ? step?.text || run?.title : "") ||
      (tasks.length ? (left.length ? "Tasks remaining: " + left.length : "All tasks complete") : "");
    rows.push({
      key,
      title: live.title || live.provider,
      label,
      text,
      counts,
      tasks,
      active,
      tone: failed
        ? "danger"
        : blocked || permission
          ? "warning"
          : active && note?.phase !== "finish"
            ? "live"
            : "normal",
    });
  }
  // A quiet agent's previous result must never cover another agent that is still working.
  const current = rows.filter((r) => r.active);
  if (current.length) return current;
  return rows.filter((r) => r.key === agents[0]?.key);
}
