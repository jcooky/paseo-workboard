import { readFileSync } from "node:fs";
import { parseAction } from "../shared/protocol.ts";
import { Store } from "./state.ts";
import { project } from "./project.ts";

function main() {
  const [name, arg, ...extras] = process.argv.slice(2);
  const ws = process.env.PASEO_WORKSPACE_ID;
  const agent = process.env.PASEO_AGENT_ID;
  if (!ws || !name || extras.length)
    throw Error(
      "Usage in a Paseo workspace: workboard <progress|read|write|patch|patch_many|experiment|experiments|link|history|diff|restore|data|publish|project> '[JSON object]' (or - for stdin)",
    );
  const value = JSON.parse(arg === "-" ? readFileSync(0, "utf8") : (arg ?? "{}"));
  const action = parseAction({ ...value, op: name });
  if (name === "progress" && !agent) throw Error("progress requires PASEO_AGENT_ID.");
  const author = name === "progress" && agent ? agent : "cli:" + (agent || "local");
  const store = new Store();
  try {
    const result =
      action.op === "project"
        ? project(store, ws, author, process.env.PASEO_AGENT_CWD || process.cwd(), action)
        : store.run(ws, author, action);
    console.log(JSON.stringify(result));
    if (result.conflict) process.exitCode = 2;
  } finally {
    store.close();
  }
}
try {
  main();
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
}
