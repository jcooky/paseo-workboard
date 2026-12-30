import { defineAgentTool, type PluginServerContext, type AgentToolContext } from "@getpaseo/plugin/server";
import { ops, parseAction, type Name, type Action, type Result } from "./shared/protocol";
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
      if (since === cursor) return JSON.stringify({ version: store.head(workspaceId), cursor });
      return JSON.stringify({ ...store.data(workspaceId), cursor });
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
          const result = await run(agent.workspaceId, agent.id, parseAction({ ...input, op }), paseo);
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
    const hint =
      "When working on this workspace's shared Workboard, designing its HTML, monitoring long jobs there or handing off multi-agent work, use the paseo-workboard skill or workboard_read({guide:true}). Choose a layout for the task. Preserve concurrent edits by patching your assigned static element ID with the base you read. Resolve conflicts before retrying.";
    return {
      ...request,
      tools: [...request.tools, ...allowed],
      ...(request.capabilities.appendSystemPrompt && allowed.some((t) => t.name === "workboard_read")
        ? { appendSystemPrompt: [...(request.appendSystemPrompt ?? []), hint] }
        : {}),
    };
  });
  return () => {
    stop();
    store.close();
  };
}
