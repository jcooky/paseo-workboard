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
import { LIMIT, type Result, type Action } from "../shared/protocol.ts";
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
    throw Error("일반 파일만 열 수 있습니다. 파일 크기와 링크를 확인하세요. " + path);
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    return readFileSync(fd, "utf8");
  } finally {
    closeSync(fd);
  }
}
function files(dir: string) {
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (stat && !stat.isDirectory()) throw Error(folder + " 경로가 디렉터리가 아니거나 심볼릭 링크입니다.");
  const html = file(join(dir, "board.html"), LIMIT);
  const log = file(join(dir, "history.jsonl"), maxLog);
  const token = createHash("sha256")
    .update(JSON.stringify([html, log]))
    .digest("hex");
  return { html, log, token };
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
export function project(
  store: Store,
  ws: string,
  author: string,
  root: string,
  op: Extract<Action, { op: "project" }>,
): Result {
  const dir = join(realpathSync(root), folder);
  const initial = files(dir);
  const head = store.head(ws);
  if (op.action === "status")
    return { version: head, file: initial.html !== null, history: initial.log !== null, token: initial.token };
  if (op.base !== head || op.token !== initial.token)
    return {
      version: head,
      conflict: "문서 또는 프로젝트 파일이 바뀌었습니다.",
      advice: "project status로 양쪽 버전을 확인한 뒤 다시 시도하세요.",
    };
  if (op.action === "import") {
    if (!initial.html) throw Error("가져올 board.html이 없습니다.");
    if (!op.history)
      return store.edit(ws, author, {
        op: "write",
        base: head,
        reason: op.reason || "Git에서 board.html 가져오기",
        html: initial.html,
      });
    if (!initial.log || head !== 0) throw Error("전체 이력은 비어 있는 보드에만 가져올 수 있습니다.");
    const rows = initial.log
      .trimEnd()
      .split("\n")
      .map((line, index) => {
        const row = item.parse(JSON.parse(line));
        if (row.version !== index + 1 || row.parent !== index || row.base < 0 || row.base > index)
          throw Error("이력의 버전 연결이 올바르지 않습니다.");
        regions(row.html);
        return row;
      });
    if (rows[rows.length - 1].html !== initial.html)
      throw Error("board.html과 이력의 최종 버전이 다릅니다. HTML만 가져오거나 이력을 다시 내보내세요.");
    return store.lock(() => {
      if (store.head(ws) !== 0) throw Error("다른 편집자가 먼저 보드를 만들었습니다.");
      const add = store.db.prepare(
        "INSERT INTO revisions(ws,version,parent,base,at,author,reason,target,html) VALUES(?,?,?,?,?,?,?,?,?)",
      );
      for (const r of rows) add.run(ws, r.version, r.parent, r.base, r.at, r.author, r.reason, r.target, r.html);
      return { version: rows.length, summary: "Git 이력을 가져왔습니다. 작성자는 파일에 기록된 값입니다." };
    });
  }
  if (!head) throw Error("먼저 보드를 작성하세요.");
  if (initial.log !== null && !op.history)
    throw Error("기존 history.jsonl이 있습니다. 이력 포함을 선택하거나 파일을 직접 정리하세요.");
  const snapshot = store.read(ws, head);
  let log = "";
  if (op.history) {
    for (let v = 1; v <= head; v++) {
      log += JSON.stringify(store.read(ws, v)) + "\n";
      if (log.length > maxLog) throw Error("전체 이력이 32 MiB를 넘습니다. HTML만 내보내세요.");
    }
    if (Buffer.byteLength(log) > maxLog) throw Error("전체 이력이 32 MiB를 넘습니다.");
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!lstatSync(dir).isDirectory()) throw Error("내보낼 경로를 확인하세요.");
  const lock = join(dir, ".export.lock");
  const fd = openSync(lock, "wx", 0o600);
  try {
    if (files(dir).token !== initial.token || store.head(ws) !== head)
      throw Error("다른 편집으로 내용이 바뀌었습니다. 파일을 다시 확인하세요.");
    if (op.history) save(dir, "history.jsonl", log);
    save(dir, "board.html", snapshot.html);
    return {
      version: head,
      summary:
        folder +
        "/board.html" +
        (op.history ? " 및 history.jsonl" : "") +
        " 저장 완료. Git에는 아직 추가하지 않았습니다.",
    };
  } finally {
    closeSync(fd);
    rmSync(lock, { force: true });
  }
}
