// Agents may see only tool names until they search for one. Give timing and inputs at open.
export function instructions(names: string[]) {
  const has = (op: string) => names.includes("workboard_" + op);
  const live = has("progress");
  const edit = has("read") && has("patch") && has("write");
  const track = has("experiment") && has("experiments");
  if (!live && !edit && !track) return "";
  return [
    "The user follows work in Paseo Workboard. Update it without being asked unless they opt out. Never copy transcripts, reasoning, secrets or raw logs.",
    live
      ? 'For multi-step work, research, tests or deliverables, find and call workboard_progress immediately with {phase:"start",text:"…"}, again at each new step (phase:"step"), when blocked ("blocked"), and before your final answer ("finish" with the outcome). Write one short line in the user’s language. Only include done and total together for measured counts. No HTML read needed. Skip quick answers, lookups and tiny edits.'
      : "",
    track
      ? "Check IDs with workboard_experiments. Record each substantive training, inference, evaluation or test run with workboard_experiment at start and outcome with stable ID, topic, status and evidence. Skip examples and trivial checks. First save links the current question. Link HTML rows with data-workboard-experiment set to the run ID."
      : "",
    edit
      ? "Refresh the saved HTML on meaningful decisions, topic changes and handoffs, including stale results before finishing. Use the paseo-workboard skill or workboard_read({guide:true}). Read the actual base before editing. Create a compact HTML summary if empty, otherwise preserve designs and other agents’ work. IDs coordinate edits and do not imply ownership. Show one key result in the sidebar. Put long lists and decisions in the detail view using html[data-workboard-view='detail'] or collapsed details. The status line already opens the task modal. Resolve conflicts before retrying."
      : "",
    edit && has("patch_many") ? "Use workboard_patch_many for related markup, CSS and JS edits." : "",
  ]
    .filter(Boolean)
    .join(" ");
}
