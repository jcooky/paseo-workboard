import { DatabaseSync } from "node:sqlite";
import { homedir } from "node:os";
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import type { Action, Draft, Stamp, Result, Signal } from "../shared/protocol.ts";
import { compare, part, patch, regions } from "./document.ts";

type Revision = Stamp & { html: string };
const columns = "version,parent,base,at,author,reason,target";
const empty: Revision = { version: 0, parent: 0, base: 0, at: "", author: "", reason: "", target: "", html: "" };
export function localFile() {
  const root = join(homedir(), ".local", "state", "paseo-workboard");
  mkdirSync(root, { recursive: true, mode: 0o700 });
  return join(root, "workboard.sqlite");
}
export class Store {
  db: DatabaseSync;
  constructor(file = localFile()) {
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS revisions(
      ws TEXT NOT NULL,version INTEGER NOT NULL,parent INTEGER,base INTEGER,
      at TEXT,author TEXT,reason TEXT,target TEXT,html TEXT,PRIMARY KEY(ws,version));
    CREATE TABLE IF NOT EXISTS drafts(
      id INTEGER PRIMARY KEY,ws TEXT,base INTEGER,head INTEGER,
      at TEXT,author TEXT,reason TEXT,target TEXT,cause TEXT,html TEXT);
    CREATE INDEX IF NOT EXISTS drafts_by_ws ON drafts(ws,id);
    CREATE TABLE IF NOT EXISTS samples(ws TEXT PRIMARY KEY,cursor INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS signals(
      ws TEXT,channel TEXT,version INTEGER,at TEXT,author TEXT,json TEXT,PRIMARY KEY(ws,channel,version));
  `);
  }
  close() {
    this.db.close();
  }
  lock<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      this.db.exec("COMMIT");
      return value;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  head(ws: string) {
    return (this.db.prepare("SELECT max(version) AS v FROM revisions WHERE ws=?").get(ws)?.v as number | null) ?? 0;
  }
  read(ws: string, v = this.head(ws)): Revision {
    if (!v) return empty;
    const r = this.db.prepare("SELECT " + columns + ",html FROM revisions WHERE ws=? AND version=?").get(ws, v);
    if (!r) throw Error("이 작업공간에 v" + v + " 버전이 없습니다.");
    return r as Revision;
  }
  history(ws: string, before = Number.MAX_SAFE_INTEGER, limit = 20): Result {
    const versions = this.db
      .prepare("SELECT " + columns + " FROM revisions WHERE ws=? AND version<? ORDER BY version DESC LIMIT ?")
      .all(ws, before, limit) as Stamp[];
    const drafts = this.db
      .prepare("SELECT id,base,head,at,author,reason,target,cause FROM drafts WHERE ws=? ORDER BY id DESC LIMIT 20")
      .all(ws) as Draft[];
    return { version: this.head(ws), versions, drafts };
  }
  readDocument(ws: string, op: Extract<Action, { op: "read" }>): Result {
    if (op.draft) {
      const row = this.db
        .prepare("SELECT id,base,head,at,author,reason,target,cause,html FROM drafts WHERE ws=? AND id=?")
        .get(ws, op.draft);
      if (!row) throw Error("충돌 초안이 없습니다.");
      const { html, ...draft } = row;
      return { version: this.head(ws), draft: draft as Draft, html: String(html) };
    }
    const { version, html, at, author } = this.read(ws, op.version);
    return {
      version,
      at,
      author,
      html: op.target ? part(html, op.target).content : html,
      ids: [...regions(html)]
        .filter(([, bounds]) => bounds.close >= bounds.inner)
        .map(([id]) => id)
        .reverse(),
    };
  }
  edit(ws: string, author: string, op: Extract<Action, { op: "write" | "patch" | "restore" }>): Result {
    return this.lock(() => {
      const latest = this.read(ws);
      const base = this.read(ws, op.base);
      const target = op.op === "patch" ? op.target : "";
      const wanted = op.op === "restore" ? this.read(ws, op.version).html : op.html;
      const at = new Date().toISOString();
      const reason = op.op === "restore" ? "v" + op.version + " 복원 / " + op.reason : op.reason;
      const conflict = (cause: string): Result => {
        const draft = { base: base.version, head: latest.version, author, at, reason, target, cause };
        const id = this.db
          .prepare("INSERT INTO drafts(ws,base,head,at,author,reason,target,cause,html) VALUES(?,?,?,?,?,?,?,?,?)")
          .run(ws, op.base, latest.version, at, author, reason, target, cause, wanted).lastInsertRowid;
        const stem = target || "board";
        return {
          version: latest.version,
          conflict: cause,
          draft: { id: Number(id), ...draft },
          advice: `v${op.base} → v${latest.version} 차이와 초안 ${id}을 확인하세요. 최신 문서를 다시 읽고 변경을 합치거나 #${stem}-a, #${stem}-b처럼 독립된 형제 요소에 서로 다른 ID를 배정하세요. 기존 변경을 지운 채 버전만 올려 재시도하지 마세요.`,
          diff: compare(base.html, latest.html, op.base, latest.version),
        };
      };
      let next = wanted;
      if (target) {
        const old = part(base.html, target);
        if (latest.version !== base.version) {
          let current;
          try {
            current = part(latest.html, target);
          } catch {
            return conflict("#" + target + " 요소가 삭제되거나 이름 또는 구조가 변경됐습니다.");
          }
          if (old.outer !== current.outer) {
            const who = this.db
              .prepare(
                "SELECT DISTINCT author FROM revisions WHERE ws=? AND version>? AND (target=? OR target='') LIMIT 6",
              )
              .all(ws, op.base, target)
              .map((r) => r.author)
              .join(", ");
            return conflict(
              "#" + target + "의 내용 또는 속성이 이미 수정됐습니다. 관련 편집자 " + (who || latest.author),
            );
          }
        }
        next = patch(latest.html, target, wanted);
      } else if (latest.version !== base.version) {
        return conflict("전체 문서의 기준 버전이 오래됐습니다. 최근 편집자 " + latest.author + " / " + latest.reason);
      }
      if (!next.trim()) throw Error("비어 있는 HTML은 저장할 수 없습니다.");
      regions(next);
      if (next === latest.html) return { version: latest.version, summary: "변경 없음" };
      const version = latest.version + 1;
      this.db
        .prepare("INSERT INTO revisions(ws,version,parent,base,at,author,reason,target,html) VALUES(?,?,?,?,?,?,?,?,?)")
        .run(ws, version, latest.version, op.base, at, author, reason, target, next);
      return {
        version,
        at,
        author,
        summary: op.base === latest.version ? "저장 완료" : "다른 영역의 변경을 유지하고 병합했습니다.",
      };
    });
  }
  cursor(ws: string) {
    return Number(this.db.prepare("SELECT cursor AS id FROM samples WHERE ws=?").get(ws)?.id ?? 0);
  }
  data(ws: string, channel?: string, version?: number): Result {
    if (version !== undefined && !channel) throw Error("이전 데이터 조회에는 채널 이름이 필요합니다.");
    const rows = channel
      ? version !== undefined
        ? this.db.prepare("SELECT * FROM signals WHERE ws=? AND channel=? AND version=?").all(ws, channel, version)
        : this.db
            .prepare("SELECT * FROM signals WHERE ws=? AND channel=? ORDER BY version DESC LIMIT 1")
            .all(ws, channel)
      : this.db
          .prepare(
            "SELECT s.* FROM signals s JOIN (SELECT channel,max(version) AS v FROM signals WHERE ws=? GROUP BY channel) t ON s.channel=t.channel AND s.version=t.v WHERE s.ws=? ORDER BY s.channel",
          )
          .all(ws, ws);
    return {
      version: this.head(ws),
      data: rows.map(({ json, ws: _, ...item }) => ({ ...item, value: JSON.parse(String(json)) }) as Signal),
    };
  }
  publish(ws: string, author: string, op: Extract<Action, { op: "publish" }>): Result {
    const value = JSON.parse(op.json);
    if (Buffer.byteLength(op.json) > 16384) throw Error("한 채널의 JSON은 16 KiB 이내여야 합니다.");
    return this.lock(() => {
      const current = this.data(ws, op.channel);
      const previous = current.data?.[0];
      if ((previous?.version ?? 0) !== op.base)
        return {
          ...current,
          conflict: "데이터 채널이 이미 갱신됐습니다.",
          advice: "마지막 값을 읽고 합치거나 독립된 채널을 사용하세요.",
        };
      if (!previous && this.data(ws).data!.length >= 32) throw Error("채널은 작업공간마다 최대 32개입니다.");
      const at = new Date().toISOString(),
        version = op.base + 1;
      this.db
        .prepare("INSERT INTO signals(ws,channel,version,at,author,json) VALUES(?,?,?,?,?,?)")
        .run(ws, op.channel, version, at, author, op.json);
      this.db
        .prepare("INSERT INTO samples(ws,cursor) VALUES(?,1) ON CONFLICT(ws) DO UPDATE SET cursor=cursor+1")
        .run(ws);
      return { version: this.head(ws), data: [{ channel: op.channel, at, version, author, value }] };
    });
  }
  run(ws: string, author: string, op: Exclude<Action, { op: "project" }>): Result {
    switch (op.op) {
      case "history":
        return this.history(ws, op.before, op.limit);
      case "diff": {
        const a = this.read(ws, op.from),
          b = this.read(ws, op.to);
        return { version: b.version, diff: compare(a.html, b.html, a.version, b.version) };
      }
      case "read":
        return this.readDocument(ws, op);
      case "data":
        return this.data(ws, op.channel, op.version);
      case "publish":
        return this.publish(ws, author, op);
      default:
        return this.edit(ws, author, op);
    }
  }
}
