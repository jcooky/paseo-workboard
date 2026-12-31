import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  type Draft,
  type EditConflict,
  type Edited,
  joinTargets,
  type Name,
  type Op,
  type Poll,
  type Progress,
  type Question,
  type Results,
  type Run,
  type Signal,
  type Stamp,
  splitTargets,
} from "../shared/protocol.ts";
import { compare, part, ranges, regions, replaceParts } from "./document.ts";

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
    CREATE TABLE IF NOT EXISTS experiments(
      seq INTEGER PRIMARY KEY,ws TEXT NOT NULL,id TEXT NOT NULL,version INTEGER NOT NULL,at TEXT,author TEXT,
      topic TEXT,title TEXT,stage TEXT,status TEXT,note TEXT,UNIQUE(ws,id,version));
    CREATE INDEX IF NOT EXISTS experiments_by_ws ON experiments(ws,seq);
    CREATE TABLE IF NOT EXISTS experiment_links(
      seq INTEGER PRIMARY KEY,ws TEXT NOT NULL,id TEXT NOT NULL,version INTEGER NOT NULL,
      at TEXT,author TEXT,source TEXT NOT NULL,UNIQUE(ws,id,version));
    CREATE INDEX IF NOT EXISTS links_by_ws ON experiment_links(ws,seq);
    CREATE TABLE IF NOT EXISTS progress(
      ws TEXT NOT NULL,author TEXT NOT NULL,at TEXT NOT NULL,phase TEXT NOT NULL,text TEXT NOT NULL,
      done INTEGER,total INTEGER,PRIMARY KEY(ws,author));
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
    if (!r) throw Error("Revision #" + v + " does not exist in this workspace.");
    return r as Revision;
  }
  // Call inside lock() after checking that r.version follows the head.
  append(ws: string, r: Revision) {
    this.db
      .prepare("INSERT INTO revisions(ws,version,parent,base,at,author,reason,target,html) VALUES(?,?,?,?,?,?,?,?,?)")
      .run(ws, r.version, r.parent, r.base, r.at, r.author, r.reason, r.target, r.html);
  }
  history(ws: string, before = Number.MAX_SAFE_INTEGER, limit = 20): Results["history"] {
    const versions = this.db
      .prepare("SELECT " + columns + " FROM revisions WHERE ws=? AND version<? ORDER BY version DESC LIMIT ?")
      .all(ws, before, limit) as Stamp[];
    const drafts = this.db
      .prepare("SELECT id,base,head,at,author,reason,target,cause FROM drafts WHERE ws=? ORDER BY id DESC LIMIT 20")
      .all(ws) as Draft[];
    return { version: this.head(ws), versions, drafts };
  }
  diff(ws: string, from: number, to?: number): Results["diff"] {
    const a = this.read(ws, from),
      b = this.read(ws, to);
    return { version: b.version, diff: compare(a.html, b.html, a.version, b.version) };
  }
  readDocument(ws: string, op: Op<"read">): Results["read"] {
    if (op.draft) {
      const row = this.db
        .prepare("SELECT id,base,head,at,author,reason,target,cause,html FROM drafts WHERE ws=? AND id=?")
        .get(ws, op.draft);
      if (!row) throw Error("Conflict draft not found.");
      const { html, ...draft } = row;
      const content =
        splitTargets(String(draft.target)).length > 1 ? { changes: JSON.parse(String(html)) } : { html: String(html) };
      return { version: this.head(ws), draft: draft as Draft, ...content };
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
  edit(ws: string, author: string, op: Op<"write" | "patch" | "patch_many" | "restore">): Edited {
    return this.lock(() => {
      const latest = this.read(ws);
      const base = this.read(ws, op.base);
      const changes =
        op.op === "patch_many" ? op.changes : op.op === "patch" ? [{ target: op.target, html: op.html }] : [];
      const target = joinTargets(changes.map((c) => c.target));
      const wanted =
        op.op === "restore"
          ? this.read(ws, op.version).html
          : op.op === "patch_many"
            ? changes.length === 1
              ? changes[0].html
              : JSON.stringify(changes)
            : op.html;
      const at = new Date().toISOString();
      const reason = op.op === "restore" ? "Restore revision #" + op.version + " / " + op.reason : op.reason;
      const conflict = (cause: string, stem = changes[0]?.target || "board"): EditConflict => {
        const draft = { base: base.version, head: latest.version, author, at, reason, target, cause };
        const id = this.db
          .prepare("INSERT INTO drafts(ws,base,head,at,author,reason,target,cause,html) VALUES(?,?,?,?,?,?,?,?,?)")
          .run(ws, op.base, latest.version, at, author, reason, target, cause, wanted).lastInsertRowid;

        return {
          version: latest.version,
          conflict: cause,
          draft: { id: Number(id), ...draft },
          advice: `Review the diff from #${op.base} to #${latest.version} and draft ${id}. No changes were applied. Read the latest revision and merge both edits, or split the work across siblings such as #${stem}-a and #${stem}-b. Give related style and script blocks separate IDs by feature. Resolve the conflict before updating the base version.`,
          diff: compare(base.html, latest.html, op.base, latest.version),
        };
      };
      let next = wanted;
      if (target) {
        const old = ranges(base.html, changes);
        // Validate the proposal in its original context first. A new duplicate ID,
        // nesting or missing element on the latest page is a recoverable conflict.
        next = replaceParts(base.html, old);
        if (latest.version !== base.version) {
          const index = regions(latest.html);
          const changed = old.filter((r) => {
            const loc = index.get(r.target);
            return !loc || latest.html.slice(loc.start, loc.end) !== r.outer;
          });
          if (changed.length) {
            const ids = changed.map((r) => r.target);
            const recent = this.db
              .prepare(
                "SELECT author,reason,target FROM revisions WHERE ws=? AND version>? ORDER BY version DESC LIMIT 50",
              )
              .all(ws, op.base);
            const authors = recent
              .filter((r) => !r.target || splitTargets(String(r.target)).some((id) => ids.includes(id)))
              .slice(0, 3);
            const context = authors.length
              ? "Related edits: " + authors.map((r) => r.author + " / " + r.reason).join(", ")
              : "Latest edit: " + latest.author + " / " + latest.reason;
            return conflict(
              changed
                .map(
                  (r) =>
                    "#" + r.target + (index.has(r.target) ? " content or attributes changed" : " removed or renamed"),
                )
                .join(", ") +
                ". " +
                context,
              ids[0],
            );
          }
          try {
            next = replaceParts(latest.html, ranges(latest.html, changes));
          } catch (error) {
            return conflict("Could not merge with the latest revision. " + String(error));
          }
        }
      } else if (latest.version !== base.version) {
        return conflict(
          "The base revision for this full-page edit is stale. Last edited by " + latest.author + " / " + latest.reason,
        );
      }
      if (!next.trim()) throw Error("Cannot save empty HTML.");
      regions(next);
      if (next === latest.html) return { version: latest.version, summary: "No changes" };
      const version = latest.version + 1;
      this.append(ws, { version, parent: latest.version, base: op.base, at, author, reason, target, html: next });
      return {
        version,
        at,
        author,
        summary: op.base === latest.version ? "Saved" : "Merged while preserving changes to other regions.",
      };
    });
  }
  runCursor(ws: string) {
    return Number(
      this.db
        .prepare(
          `SELECT
      coalesce((SELECT max(seq) FROM experiments WHERE ws=?),0) +
      coalesce((SELECT max(seq) FROM experiment_links WHERE ws=?),0) AS last`,
        )
        .get(ws, ws)?.last,
    );
  }
  experiments(ws: string, id?: string, before = Number.MAX_SAFE_INTEGER): Results["experiments"] {
    const filter = id ? "e.id=?" : "e.seq IN (SELECT max(seq) FROM experiments WHERE ws=? GROUP BY id)";
    const rows = this.db
      .prepare(
        `SELECT e.seq,e.id,e.version,e.at,e.author,e.topic,e.title,e.stage,e.status,e.note,
      l.version AS linkVersion,l.source AS address FROM experiments e
      LEFT JOIN experiment_links l ON l.seq = (SELECT max(seq) FROM experiment_links WHERE ws=e.ws AND id=e.id)
      WHERE e.ws=? AND ${filter} AND e.seq<? ORDER BY e.seq DESC LIMIT 51`,
      )
      .all(ws, id ?? ws, before) as (Omit<Run, "source" | "linkVersion"> & {
      address: string | null;
      linkVersion: number | null;
    })[];
    const runs = rows
      .slice(0, 50)
      .map(({ address, linkVersion, ...run }) =>
        address && linkVersion ? { ...run, linkVersion, source: JSON.parse(address) as Question } : run,
      );
    return { version: this.head(ws), runs, more: rows.length > 50 };
  }
  private addLink(ws: string, author: string, id: string, version: number, source: Question) {
    this.db
      .prepare("INSERT INTO experiment_links(ws,id,version,at,author,source) VALUES(?,?,?,?,?,?)")
      .run(ws, id, version, new Date().toISOString(), author, JSON.stringify(source));
  }
  link(ws: string, author: string, op: Op<"link">): Results["link"] {
    return this.lock(() => {
      const current = this.experiments(ws, op.id).runs[0];
      if (!current) throw Error("Experiment not found in this workspace.");
      if ((current.linkVersion ?? 0) !== op.base)
        return {
          version: this.head(ws),
          runs: [current],
          conflict: "The starting question changed.",
          advice: "Check the latest link and use its linkVersion as base.",
        };
      this.addLink(ws, author, op.id, op.base + 1, op.source);
      return { version: this.head(ws), runs: this.experiments(ws, op.id).runs.slice(0, 1) };
    });
  }
  experiment(ws: string, author: string, op: Op<"experiment">, source?: Question): Results["experiment"] {
    return this.lock(() => {
      const previous = this.experiments(ws, op.id).runs[0];
      if ((previous?.version ?? 0) !== op.base)
        return {
          version: this.head(ws),
          runs: previous ? [previous] : [],
          conflict: "This experiment has changed.",
          advice: "Review the latest record and merge your changes. Use a new ID for a separate run.",
        };
      const { id, topic, title, stage, status, note } = op;
      this.db
        .prepare(
          "INSERT INTO experiments(ws,id,version,at,author,topic,title,stage,status,note) VALUES(?,?,?,?,?,?,?,?,?,?)",
        )
        .run(ws, id, op.base + 1, new Date().toISOString(), author, topic, title, stage, status, note);
      if (!previous && source) this.addLink(ws, author, id, 1, source);
      return { version: this.head(ws), runs: this.experiments(ws, id).runs.slice(0, 1) };
    });
  }
  // One replaceable checkpoint per visible agent. Never feed it to user scripts or Git.
  progress(ws: string): Progress[] {
    const rows = this.db
      .prepare("SELECT author,at,phase,text,done,total FROM progress WHERE ws=? ORDER BY at DESC")
      .all(ws);
    return rows.map(({ done, total, ...item }) => (done == null ? item : { ...item, done, total })) as Progress[];
  }
  checkpoint(ws: string, author: string, op: Op<"progress">): Results["progress"] {
    const { phase, text, done, total } = op;
    if ((done === undefined) !== (total === undefined) || (done !== undefined && total !== undefined && done > total))
      throw Error("Supply done and total together. The completed count cannot exceed the total.");
    const at = new Date().toISOString();
    return this.lock(() => {
      this.db
        .prepare("INSERT OR REPLACE INTO progress(ws,author,at,phase,text,done,total) VALUES(?,?,?,?,?,?,?)")
        .run(ws, author, at, phase, text, done ?? null, total ?? null);
      this.tick(ws);
      return { version: this.head(ws), progress: [{ author, at, phase, text, done, total }] };
    });
  }
  private tick(ws: string) {
    this.db.prepare("INSERT INTO samples(ws,cursor) VALUES(?,1) ON CONFLICT(ws) DO UPDATE SET cursor=cursor+1").run(ws);
  }
  cursor(ws: string) {
    return Number(this.db.prepare("SELECT cursor AS id FROM samples WHERE ws=?").get(ws)?.id ?? 0);
  }
  data(ws: string, channel?: string, version?: number): Results["data"] {
    if (version !== undefined && !channel) throw Error("Specify a channel to read an earlier sample.");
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
  // What an open board checks every few seconds. Skips unchanged content.
  poll(ws: string, since?: number): Poll {
    const state = { version: this.head(ws), cursor: this.cursor(ws), runCursor: this.runCursor(ws) };
    return since === state.cursor ? state : { ...state, data: this.data(ws).data, progress: this.progress(ws) };
  }
  publish(ws: string, author: string, op: Op<"publish">): Results["publish"] {
    const value = JSON.parse(op.json);
    if (Buffer.byteLength(op.json) > 16384) throw Error("Channel JSON must fit within 16 KiB.");
    return this.lock(() => {
      const current = this.data(ws, op.channel);
      const previous = current.data[0];
      if ((previous?.version ?? 0) !== op.base)
        return {
          ...current,
          conflict: "This channel has already been updated.",
          advice: "Read and merge the latest value or use a separate channel.",
        };
      if (!previous && this.data(ws).data.length >= 32) throw Error("Each workspace supports up to 32 channels.");
      const at = new Date().toISOString(),
        version = op.base + 1;
      this.db
        .prepare("INSERT INTO signals(ws,channel,version,at,author,json) VALUES(?,?,?,?,?,?)")
        .run(ws, op.channel, version, at, author, op.json);
      this.tick(ws);
      return { version: this.head(ws), data: [{ channel: op.channel, at, version, author, value }] };
    });
  }
  run<K extends keyof typeof handlers>(ws: string, author: string, op: Op<K>): Results[K] {
    const handle = handlers[op.op] as Handler<K>;
    return handle(this, ws, author, op);
  }
}

type Handler<K extends Name> = (store: Store, ws: string, author: string, op: Op<K>) => Results[K];
// Project files need a directory, so server/project.ts handles that operation.
const handlers: { [K in Exclude<Name, "project">]: Handler<K> } = {
  read: (store, ws, _, op) => store.readDocument(ws, op),
  write: (store, ws, author, op) => store.edit(ws, author, op),
  patch: (store, ws, author, op) => store.edit(ws, author, op),
  patch_many: (store, ws, author, op) => store.edit(ws, author, op),
  restore: (store, ws, author, op) => store.edit(ws, author, op),
  history: (store, ws, _, op) => store.history(ws, op.before, op.limit),
  diff: (store, ws, _, op) => store.diff(ws, op.from, op.to),
  experiment: (store, ws, author, op) => store.experiment(ws, author, op),
  experiments: (store, ws, _, op) => store.experiments(ws, op.id, op.before),
  link: (store, ws, author, op) => store.link(ws, author, op),
  progress: (store, ws, author, op) => store.checkpoint(ws, author, op),
  data: (store, ws, _, op) => store.data(ws, op.channel, op.version),
  publish: (store, ws, author, op) => store.publish(ws, author, op),
};
