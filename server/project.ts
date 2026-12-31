import {
  constants,
  closeSync,
  openSync,
  readFileSync,
  realpathSync,
  lstatSync,
  renameSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { LIMIT, type Edited, type Op, type ProjectSaved, type ProjectStatus } from "../shared/protocol.ts";
import { regions } from "./document.ts";
import type { Store } from "./state.ts";

const maxLog = 32 * 1024 * 1024;
const folder = ".paseo-workboard";
const item = z.object({
  version: z.number().int(),
  base: z.number().int(),
  parent: z.number().int(),
  at: z.iso.datetime(),
  author: z.string().max(300),
  target: z.string().max(2000),
  reason: z.string().max(400),
  html: z.string().min(1),
});
function file(path: string, max: number) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile() || stat.size > max || stat.nlink > 1)
    throw Error("Only regular files are supported. Check the file size and any links. " + path);
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    return readFileSync(fd, "utf8");
  } finally {
    closeSync(fd);
  }
}
type Files = { dir: string; html: string | null; log: string | null; token: string };
function files(root: string): Files {
  const dir = join(realpathSync(root), folder);
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (stat && !stat.isDirectory()) throw Error(folder + " must be a directory. Symbolic links are unsupported.");
  const html = file(join(dir, "board.html"), LIMIT);
  const log = file(join(dir, "history.jsonl"), maxLog);
  const token = createHash("sha256")
    .update(JSON.stringify([html, log]))
    .digest("hex");
  return { dir, html, log, token };
}
function save(dir: string, name: string, body: string) {
  const tmp = join(dir, "." + randomUUID() + ".tmp");
  try {
    writeFileSync(tmp, body, { flag: "wx", mode: 0o600 });
    renameSync(tmp, join(dir, name));
  } finally {
    rmSync(tmp, { force: true });
  }
}
export function projectStatus(
  store: Store,
  ws: string,
  root: string,
  { html, log, token } = files(root),
): ProjectStatus {
  return { version: store.head(ws), file: html !== null, history: log !== null, token };
}

function importFiles(store: Store, ws: string, author: string, { html, log }: Files, op: Op<"project">): Edited {
  if (!html) throw Error("No board.html file to import.");
  const head = store.head(ws);
  if (!op.history) {
    const reason = op.reason || "Import board.html from Git";
    return store.edit(ws, author, { op: "write", base: head, reason, html });
  }
  if (!log || head !== 0) throw Error("Only an empty board can import full history.");
  const rows = log
    .trimEnd()
    .split("\n")
    .map((line, index) => {
      const row = item.parse(JSON.parse(line));
      if (row.version !== index + 1 || row.parent !== index || row.base < 0 || row.base > index)
        throw Error("The history contains an invalid revision chain.");
      regions(row.html);
      return row;
    });
  if (rows[rows.length - 1].html !== html)
    throw Error("board.html differs from the last revision. Import just the HTML or export history again.");
  return store.lock(() => {
    if (store.head(ws) !== 0) throw Error("Another editor has already created the board.");
    for (const row of rows) store.append(ws, row);
    return { version: rows.length, summary: "Imported history from Git. Author IDs come from the file." };
  });
}

function historyLog(store: Store, ws: string, head: number) {
  let log = "";
  let size = 0;
  for (let v = 1; v <= head; v++) {
    const line = JSON.stringify(store.read(ws, v)) + "\n";
    size += Buffer.byteLength(line);
    if (size > maxLog) throw Error("History exceeds 32 MiB. Export just the HTML.");
    log += line;
  }
  return log;
}

function exportFiles(store: Store, ws: string, root: string, found: Files, op: Op<"project">): ProjectSaved {
  const { dir, log, token } = found;
  const head = store.head(ws);
  if (!head) throw Error("Create a board first.");
  if (log !== null && !op.history)
    throw Error("history.jsonl already exists. Include history or move the file aside.");
  const history = op.history ? historyLog(store, ws, head) : undefined;
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Exports on this host share the database, so its write lock also serializes them.
  // Unlike a lock file, it is released if the process stops partway.
  return store.lock(() => {
    if (files(root).token !== token || store.head(ws) !== head)
      throw Error("Another edit changed the content. Check the files again.");
    if (history !== undefined) save(dir, "history.jsonl", history);
    save(dir, "board.html", store.read(ws, head).html);
    const saved = folder + "/board.html" + (op.history ? " and history.jsonl" : "");
    return { version: head, summary: saved + " saved. Review the files before staging them in Git." };
  });
}

export function project(
  store: Store,
  ws: string,
  author: string,
  root: string,
  op: Op<"project">,
): ProjectStatus | ProjectSaved {
  const found = files(root);
  const status = projectStatus(store, ws, root, found);
  if (op.action === "status") return status;
  if (op.base !== status.version || op.token !== status.token)
    return {
      version: status.version,
      conflict: "The document or project files have changed.",
      advice: "Check both versions with project status before retrying.",
    };
  return op.action === "import"
    ? importFiles(store, ws, author, found, op)
    : exportFiles(store, ws, root, found, op);
}
