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
      ? "Check IDs with workboard_experiments. Record each substantive training, inference, evaluation or test run with workboard_experiment at start and outcome with stable ID, topic, status and evidence. Skip examples and trivial checks. First save links the current question. On the page, give a run that has a source its own Open chat button (class wb-chat) with data-workboard-experiment set to the run ID, outside <summary>."
      : "",
    edit
      ? 'Refresh the saved HTML on meaningful decisions, topic changes and handoffs, including stale results before finishing. Use the paseo-workboard skill or workboard_read({guide:true}). Read the actual base before editing. Create a compact HTML summary if empty, otherwise preserve other agents’ work. Keep the board modern and intuitive, so the outcome is clear at first glance. Build with the design kit in the guide and follow its size limits: class="wb" on the root, one open section for the current topic with its state, the finding as headline, up to three key numbers and the next step, and one <details> line per other topic. Put evidence in wb-detail. Move older boards to the kit when you update them, unless the user chose their layout. IDs coordinate edits and do not imply ownership. The status line already opens the task modal. Resolve conflicts before retrying.'
      : "",
    edit && has("patch_many") ? "Use workboard_patch_many for related markup, CSS and JS edits." : "",
  ]
    .filter(Boolean)
    .join(" ");
}
