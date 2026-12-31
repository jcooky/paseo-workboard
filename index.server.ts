import { defineAgentTool, type PluginServerContext, type AgentToolContext } from "@getpaseo/plugin/server";
import { latestQuestion } from "./shared/journal";
import { ops, question, parseAction, type Name, type Action, type Result } from "./shared/protocol";
import { boardRpc } from "./shared/rpc";
import { managedRoot } from "./server/workspace";
import { Store } from "./server/state";
import { project } from "./server/project";
import { guide } from "./server/guide.generated";

const descriptions: Record<Name, string> = {
  read: "Read this workspace's Workboard HTML, version and static IDs. target returns inner HTML. draft retrieves a conflict. Set guide:true for authoring instructions.",
  write:
    "Replace the entire shared HTML board, including inline CSS/JS. Read first. Use the observed base version, 0 only if empty. On conflict inspect the returned draft and merge.",
  patch:
    "Replace only the inner HTML of a unique, explicit static id. Non-overlapping concurrent changes are preserved. If rejected, inspect the conflict and coordinate sibling IDs.",
  patch_many:
    "Atomic replacements for 1 to 16 disjoint static IDs (including style and script). Pass each target and its replacement inner HTML. Any conflict saves the whole proposal as one draft.",
  experiment:
    "Record one real run or a definite plan without waiting for a request. Use a stable ID, topic, stage and observed status. First base 0, then runs[0].version. Include evidence or a short result, no secrets.",
  link: "Set the starting question for a run using an exact visible workspace question reference only. Use linkVersion as base (0 if unset). Never guess an ID.",
  experiments:
    "List the latest record per run in this workspace, or history for one id. For more use before with the last seq.",
  history:
    "List earlier Workboard revisions with authors, reasons, targets and recent conflict drafts. before is exclusive.",
  diff: "Compare two saved HTML versions as a unified diff. Defaults to the latest destination.",
  restore: "Restore an older HTML version as a new revision using the current base. Does not roll back live job data.",
  data: "Read live channel snapshots or one past sample. Channel versions are independent of HTML. Use base 0 for a new channel.",
  publish:
    "Publish a JSON value to a job channel for window.workboard.watch subscribers. Requires previous channel version, not page version. Use one channel per writer.",
  project:
    "Check status before export/import. Supply its token and version as base. Writes .paseo-workboard/board.html under this workspace only. Optional history includes old content and author IDs. No git commands.",
};
export default function contribute(server: PluginServerContext) {
  const store = new Store();
  async function directory(ws: string, paseo: AgentToolContext["paseo"]) {
    const handle = paseo.workspaces.ref(ws);
    const workspace = await handle.refresh();
    const root = workspace ? handle.directory : managedRoot(ws);
    if (!root) throw Error("이 호스트에서 작업공간을 찾을 수 없습니다.");
    return root;
  }
  async function run(
    ws: string,
    author: string,
    action: Action,
    paseo: AgentToolContext["paseo"],
    root?: string,
  ): Promise<Result> {
    if (action.op === "project") return project(store, ws, author, root ?? (await directory(ws, paseo)), action);
    const result = store.run(ws, author, action);
    if (action.op === "read" && action.guide) result.guide = guide;
    return result;
  }
  server.handle(boardRpc, async ({ workspaceId, request, since }, { paseo }) => {
    const root = await directory(workspaceId, paseo);
    const action = parseAction(JSON.parse(request));
    if (action.op === "data" && !action.channel && action.version === undefined) {
      const cursor = store.cursor(workspaceId);
      const runCursor = store.runCursor(workspaceId);
      if (since === cursor) return JSON.stringify({ version: store.head(workspaceId), cursor, runCursor });
      return JSON.stringify({ ...store.data(workspaceId), cursor, runCursor });
    }
    return JSON.stringify(await run(workspaceId, "user", action, paseo, root));
  });
  const tools = (Object.keys(ops) as Name[]).map((op) =>
    defineAgentTool({
      name: "workboard_" + op,
      description: descriptions[op],
      input: ops[op],
      async execute(input, { agent, paseo }) {
        try {
          if (!agent.workspaceId) throw Error("Workboard requires a workspace.");
          const action = parseAction({ ...input, op });
          if (action.op === "experiment" && action.base === 0 && !agent.background) {
            // A timeline lookup can fail for providers without history. Always save the run.
            let source;
            try {
              const page = await paseo.agents.ref(agent.id).timeline.refetch({
                direction: "tail",
                projection: "projected",
                limit: 1,
                wholeTurns: true,
              });
              const parsed = question.safeParse(latestQuestion(agent.id, page));
              if (parsed.success) source = parsed.data;
            } catch {
              // Unlinked runs offer a question picker in the sidebar.
            }
            const result = store.experiment(agent.workspaceId, agent.id, action, source);
            return { text: JSON.stringify(result), isError: !!result.conflict };
          }
          const result = await run(agent.workspaceId, agent.id, action, paseo);
          return { text: JSON.stringify(result), isError: !!result.conflict };
        } catch (e) {
          return { isError: true, text: e instanceof Error ? e.message : String(e) };
        }
      },
    }),
  );
  const stop = server.addHook("agent.open.before", async ({ request }) => {
    if (!request.workspaceId || request.purpose === "history" || !request.capabilities.tools) return;
    const allowed = tools.filter((t) => !request.capabilities.disabledTools.includes(t.name));
    const has = (name: string) => allowed.some((t) => t.name === "workboard_" + name);
    const hint = [
      "Paseo Workboard automatically indexes visible conversation turns locally. Do not duplicate transcripts.",
      has("experiment") && has("experiments")
        ? "Proactively record substantive research runs (training, inference, evaluation, tests) without being asked. Use workboard_experiments to check IDs and workboard_experiment at start and outcome with topic, stable run ID, status and evidence. Use a separate ID per run, no secrets. Skip examples, casual mentions and trivial checks. Link HTML experiment rows with data-workboard-experiment set to the run ID. The first tool save links the current question when available. Rows open the original conversation tab. Keep transcripts out of the sidebar."
        : "",
      has("read") && has("patch") && has("write")
        ? "For long work, significant decisions, topic changes or handoffs, keep the shared HTML Workboard useful without waiting for a request. The saved HtmlFrame is the first screen. Lead with a compact task summary and real progress. Collapse details and keep transcripts in search. Use the paseo-workboard skill or workboard_read({guide:true}). Preserve other work and designs. IDs are coordination hints, not ownership. Read the actual base before editing. Resolve conflicts before retrying."
        : "",
      has("patch_many") ? "Use workboard_patch_many for related markup, CSS and JS edits." : "",
    ]
      .filter(Boolean)
      .join(" ");
    return {
      ...request,
      tools: [...request.tools, ...allowed],
      ...(request.capabilities.appendSystemPrompt &&
      !request.background &&
      request.purpose === "interactive" &&
      request.provider !== "zcode" &&
      has("read")
        ? { appendSystemPrompt: [...(request.appendSystemPrompt ?? []), hint] }
        : {}),
    };
  });
  return () => {
    stop();
    store.close();
  };
}
