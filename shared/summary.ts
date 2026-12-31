import { previewText, type Plan, type Turn } from "./journal.ts";
import type { Run } from "./protocol.ts";

// The built-in page has no user-provided scripts. Keep its model out of the editable HTML and Git.
const clean = (s: string, n = 84) => {
  const line = s
    .slice(0, 2000)
    .replace(/```[\s\S]*?(```|$)/g, "")
    .replace(/\[([^\]\n]{1,250})\]\([^)\n]+\)/g, "$1")
    .replace(/^\s*[-#>]+\s*/gm, "")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return line.length > n ? line.slice(0, n - 1).trimEnd() + "…" : line;
};
const escaped = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const state = { running: "In progress", planned: "Planned", failed: "Failed", completed: "Completed", canceled: "Canceled" };
export function overview(
  turns: Turn[],
  plan: Plan | undefined,
  runs: Run[],
  waiting: boolean,
  problem: boolean,
  live = false,
  compact = false,
) {
  const turn = turns[0];
  const active = !live && plan && (!turn || Date.parse(plan.at) >= Date.parse(turn.at)) ? plan.items : [];
  const done = active.filter((x) => x.completed || x.status === "completed").length;
  const todo = active.filter((x) => !x.completed && x.status !== "completed");
  const step = todo.find((x) => x.status === "in_progress") ?? todo[0];
  const running = runs.find((r) => r.status === "running");
  const latest = turn ? previewText(turn, "") : "";
  const featured = !live && !step ? (running ?? (!turn ? runs[0] : undefined)) : undefined;
  const focus = step?.text || featured?.title || clean(latest, 105).replace(/([.!?])\s.*/, "$1") || turn?.prompt;
  const title = step
    ? step.status === "in_progress"
      ? "In progress"
      : "Next task"
    : running
      ? "Running"
      : latest
        ? "Latest update"
        : turn
          ? "Latest request"
          : runs.length
            ? "Latest experiment"
            : "Work summary";
  const text = (value: string, n = 84) => escaped(clean(value, n));
  const percent = active.length ? Math.floor((100 * done) / active.length) : 0;
  const recent = [...runs.filter((r) => r.status === "running"), ...runs.filter((r) => r.status !== "running")]
    .filter((r) => r !== featured)
    .slice(0, compact ? (featured ? 0 : 1) : 3);
  const items = todo.filter((t) => t !== step).slice(0, compact ? 0 : 2);
  // Skip replies that end with the Korean polite future suffix.
  const previous = turns
    .slice(1, compact ? 1 : 8)
    .map((t) => clean(previewText(t, ""), 140).replace(/([.!?])\s.*/, "$1"))
    .filter((t, i, all) => t.length > 4 && t !== focus && !/\uaca0\uc2b5\ub2c8\ub2e4[.!]?$/.test(t) && all.indexOf(t) === i)
    .slice(0, 2);
  return `<style>
   body{max-width:46rem;margin:auto;padding:16px;font-size:13px;line-height:1.52;word-break:keep-all}
   h2{margin:0 0 7px;font-size:12px;font-weight:600;color:var(--paseo-muted)}
   p{margin:0;font-size:15px;font-weight:600;letter-spacing:-.015em}
   section{margin-top:17px;border-top:1px solid var(--paseo-border);padding-top:14px}
   .row{display:flex;align-items:baseline;gap:9px;padding:4px 0}
   button{display:block;background:none;color:inherit;border:0;text-align:left;padding:0;cursor:pointer;width:100%}
   button:hover,button:focus-visible{background:var(--paseo-surface);border-radius:5px}
   .name{flex:1;min-width:0}.muted,small{color:var(--paseo-muted);font-size:12px}
   .running{color:var(--paseo-accent)}.failed{color:var(--paseo-danger)}.completed{color:var(--paseo-success)}
   .track{height:6px;border-radius:3px;overflow:hidden;margin:4px 0 9px;background:var(--paseo-border)}
   .track div{height:100%;background:var(--paseo-accent)}
   .bullet{color:var(--paseo-muted)}footer{margin-top:16px;color:var(--paseo-muted);font-size:12px}
  </style>
  ${
    live
      ? ""
      : `<h2>${title}</h2>
  <p>${featured ? `<button data-workboard-experiment="${featured.id}">${text(featured.title, 105)}</button>` : focus ? text(focus, 105) : waiting ? "Checking for updates…" : "Start a chat to see progress here."}</p>`
  }
  ${
    active.length
      ? `<section><div class="row"><b class="name">${percent}%</b><small>${done} / ${active.length} ${active.length === 1 ? "task" : "tasks"} complete</small></div>
    <div class="track" role="progressbar" aria-label="Tasks" aria-valuenow="${percent}"><div style="width:${percent}%"></div></div>
    ${items.map((t) => `<div class="row"><span class="bullet">○</span><span>${text(t.text, 54)}</span></div>`).join("")}</section>`
      : ""
  }
  ${recent.length ? `<section><h2>Experiments</h2>${recent.map((r) => `<button class="row" data-workboard-experiment="${r.id}"><span class="name">${text(r.title, 47)}</span><small class="${r.status in state ? r.status : ""}">${state[r.status]}</small></button>`).join("")}</section>` : ""}
  ${!active.length && previous.length ? `<section><h2>Earlier work</h2>${previous.map((s) => `<div class="row"><span class="bullet">–</span><span>${text(s, 68)}</span></div>`).join("")}</section>` : ""}
  ${problem ? "<footer>Some records could not be loaded. Check Search or Experiments.</footer>" : waiting ? "<footer>Loading earlier activity…</footer>" : ""}`;
}
