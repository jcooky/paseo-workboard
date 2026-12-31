import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { type DraftPage, type EditConflict, type Edited, parseAction } from "../shared/protocol.ts";
import { part } from "./document.ts";
import { project, projectStatus } from "./project.ts";
import { Store } from "./state.ts";
import { managedRoot } from "./workspace.ts";

const html = '<main id="page"><section id="a">one</section><section id="b">two</section></main>';
const start = { op: "write", reason: "init", base: 0, html } as const;
const change = { op: "patch", reason: "edit", base: 1, target: "a", html: "changed" } as const;
function temp(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "paseo-workboard-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function fixture(t: test.TestContext) {
  const db = new Store(":memory:");
  t.after(() => db.close());
  db.edit("ws", "author", start);
  return db;
}
function rejected(result: Edited): EditConflict {
  assert(result.conflict);
  return result;
}
const draftOf = (store: Store, ws: string, res: EditConflict) =>
  store.readDocument(ws, { op: "read", draft: res.draft.id }) as DraftPage;
test("separate static IDs merge and preserve the unmodified source", (t) => {
  const store = fixture(t);
  store.edit("ws", "a", change);
  const saved = store.edit("ws", "b", { ...change, target: "b", html: "B" });
  assert.equal(saved.version, 3);
  assert.equal(store.read("ws").html, html.replace("one", "changed").replace("two", "B"));
  assert.equal(store.read("ws").parent, 2);
  assert.equal(store.read("ws").base, 1);
  assert.equal(store.read("ws", 1).html, html);
  assert.equal(store.head("other"), 0);
});
test("same region, enclosing region, and whole document conflicts retain the losing draft", (t) => {
  const store = fixture(t);
  store.edit("ws", "A", change);
  for (const edit of [
    { ...change, html: "B" },
    { ...change, target: "page", html: "whole" },
    { ...start, base: 1, html: "replacement" },
  ] as const) {
    const res = rejected(store.edit("ws", "B", edit));
    assert(res.advice.includes("ID"));
    assert(res.diff.includes("changed"));
    assert.equal(draftOf(store, "ws", res).html, edit.html);
    assert.throws(() => draftOf(store, "else", res));
  }
  assert.equal(store.head("ws"), 2);
  assert.equal(store.history("ws").drafts.length, 3);
});
test("rejected edits roll back, removed targets conflict, and script text is not parsed as markup", (t) => {
  const store = fixture(t);
  assert.throws(() => store.edit("ws", "A", { ...change, html: '<h3 id="b">dup</h3>' }), /Duplicate/);
  assert.throws(() => store.edit("ws", "A", { ...change, html: "</section>outside" }));
  assert.throws(() => store.edit("ws", "A", { ...change, base: 10 }));
  assert.equal(store.head("ws"), 1);
  store.edit("ws", "a", {
    ...start,
    base: 1,
    html: '<script>let s=\'<p id="a">text</p>\'</script><div id="x">Ready ✓</div>',
  });
  assert(store.edit("ws", "agent", change).conflict);
  assert.equal(part(store.read("ws").html, "x").content, "Ready ✓");
});
test("malformed text in a page is saved instead of rejected with a parser error", (t) => {
  const store = fixture(t);
  const saved = store.edit("ws", "A", { ...change, html: "\udc00\udc00" });
  assert.equal(saved.version, 2);
  assert.equal(part(store.read("ws").html, "b").content, "two");
});
test("restore makes a new head, diff and history pagination preserve intervening work", (t) => {
  const store = fixture(t);
  store.edit("ws", "a", change);
  const restored = store.edit("ws", "b", { op: "restore", base: 2, version: 1, reason: "reset" });
  assert.equal(restored.version, 3);
  assert.equal(store.read("ws").html, html);
  assert.notEqual(store.read("ws", 2).html, html);
  assert(store.run("ws", "u", { op: "diff", from: 2 }).diff.includes("changed"));
  assert.deepEqual(
    store.history("ws", 3, 1).versions.map((x) => x.version),
    [2],
  );
});
test("streamed job samples use independent versions, retain prior values and reject stale writes", (t) => {
  const store = fixture(t);
  const sample = { op: "publish", base: 0, channel: "train", json: '{"step":1}' } as const;
  store.publish("ws", "job", sample);
  store.publish("ws", "job", { ...sample, base: 1, json: '{"step":2}' });
  assert(store.publish("ws", "stale", sample).conflict);
  assert.equal(store.head("ws"), 1);
  assert.equal(store.cursor("ws"), 2);
  assert.deepEqual(store.poll("ws", 2), { version: 1, cursor: 2, runCursor: 0 });
  assert.equal(store.poll("ws", 1).data?.length, 1);
  assert.equal(store.cursor("else"), 0);
  assert.deepEqual(store.data("ws").data[0].value, { step: 2 });
  assert.deepEqual(store.data("ws", "train", 1).data[0].value, { step: 1 });
  assert.deepEqual(store.data("else").data, []);
  assert.throws(() => parseAction({ ...sample, channel: "../bad" }));
  assert.throws(() => store.publish("ws", "bad", { ...sample, base: 2, json: "invalid" }));
});
test("two independent Node processes commit concurrently against a real SQLite file", async (t) => {
  const dir = temp(t);
  const file = join(dir, "real.sqlite");
  const store = new Store(file);
  t.after(() => store.close());
  for (const ws of ["disjoint", "overlap"]) {
    store.edit(ws, "initial", start);
    const barrier = join(dir, ws);
    const run = async (agent: string, target: string) => {
      const src = `import {Store} from ${JSON.stringify(new URL("./state.ts", import.meta.url).href)};
     const s=new Store(process.argv[1]);const base=s.head(process.argv[2]);
     const {writeFileSync,existsSync}=await import("node:fs");
     const signal=process.argv[5];writeFileSync(signal+process.argv[3],"ok");
     const until=Date.now()+10000;
     while(!existsSync(signal+"Alice")||!existsSync(signal+"Bob")){
       if(Date.now()>until)throw Error("Barrier timed out");
       await new Promise(r=>setTimeout(r,10));
     }
     console.log(JSON.stringify(s.edit(process.argv[2],process.argv[3],{op:"patch",base,reason:"test",target:process.argv[4],html:process.argv[3]})));s.close();`;
      const result = await promisify(execFile)(process.execPath, [
        "--input-type=module",
        "-e",
        src,
        file,
        ws,
        agent,
        target,
        barrier,
      ]);
      return JSON.parse(result.stdout);
    };
    const results = await Promise.all([run("Alice", "a"), run("Bob", ws === "overlap" ? "a" : "b")]);
    assert.equal(results.filter((x) => x.conflict).length, ws === "overlap" ? 1 : 0);
    assert.equal(store.head(ws), ws === "overlap" ? 2 : 3);
    if (ws === "disjoint") assert.equal(store.read(ws).html, html.replace("one", "Alice").replace("two", "Bob"));
  }
});
test("Git commit with code, fresh checkout and archive re-import preserve every HTML version", (t) => {
  const dir = temp(t),
    store = fixture(t);
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
    });
  git("init", "-q");
  writeFileSync(join(dir, "code.txt"), "example");
  store.edit("ws", "a", change);
  store.publish("ws", "a", { op: "publish", channel: "test", base: 0, json: "1" });
  function transfer(ws: string, root: string, action: "import" | "export", history: boolean) {
    const { token, version } = projectStatus(store, ws, root);
    return project(store, ws, "a", root, { op: "project", action, history, token, base: version });
  }
  transfer("ws", dir, "export", true);
  git("add", "--", "code.txt", ".paseo-workboard");
  git(
    "-c",
    "user.name=Local Test",
    "-c",
    "user.email=local@example.invalid",
    "commit",
    "-qm",
    "save code with workboard",
  );
  assert.deepEqual(git("ls-tree", "--name-only", "-r", "HEAD").trim().split("\n"), [
    ".paseo-workboard/board.html",
    ".paseo-workboard/history.jsonl",
    "code.txt",
  ]);
  const next = temp(t);
  git("clone", "--quiet", dir, next);
  transfer("clone", next, "import", true);
  assert.deepEqual(store.read("clone"), store.read("ws"));
  assert.deepEqual(store.read("clone", 1), store.read("ws", 1));
  assert.equal(store.data("clone").data.length, 0);
  assert.throws(() => transfer("clone", next, "import", true));
  transfer("html", next, "import", false);
  assert.equal(store.read("html").html, store.read("ws").html);
  assert.equal(store.head("html"), 1);
});
test("file changes and symlinks never silently replace the project copy", (t) => {
  const dir = temp(t),
    store = fixture(t);
  const { token } = projectStatus(store, "ws", dir);
  const entry = { op: "project", action: "export", token, base: 1 } as const;
  project(store, "ws", "a", dir, entry);
  const dest = join(dir, ".paseo-workboard", "board.html");
  writeFileSync(dest, "new");
  assert(project(store, "ws", "a", dir, entry).conflict);
  assert.equal(readFileSync(dest, "utf8"), "new");
  rmSync(dest);
  symlinkSync(join(dir, "outside"), dest);
  assert.throws(() => projectStatus(store, "ws", dir));
  const other = temp(t);
  symlinkSync(dir, join(other, ".paseo-workboard"));
  assert.throws(() => projectStatus(store, "ws", other));
});
test("an interrupted export does not block the next one", (t) => {
  const dir = temp(t),
    store = fixture(t);
  mkdirSync(join(dir, ".paseo-workboard"));
  writeFileSync(join(dir, ".paseo-workboard", ".export.lock"), "");
  const { token } = projectStatus(store, "ws", dir);
  project(store, "ws", "a", dir, { op: "project", action: "export", token, base: 1 });
  assert.equal(readFileSync(join(dir, ".paseo-workboard", "board.html"), "utf8"), html);
});

test("projectless fallback only accepts a real managed directory for this id", (t) => {
  const home = temp(t),
    id = "wks_0123456789abcdef";
  const dir = join(home, "workspaces", id);
  assert.equal(managedRoot(id, home), null);
  mkdirSync(dir, { recursive: true });
  assert.equal(managedRoot(id, home), dir);
  assert.equal(managedRoot("../" + id, home), null);
  rmSync(dir, { recursive: true });
  symlinkSync(home, dir);
  assert.equal(managedRoot(id, home), null);
});

test("cross-agent batch updates HTML, CSS and JS in a single revision, preserving remote edits", (t) => {
  const store = fixture(t);
  const initial = html + '<style id="css">#a{}</style><script id="js">void 0</script>';
  store.edit("ws", "A", { ...start, base: 1, html: initial });
  store.edit("ws", "A", { ...change, base: 2, target: "b", html: "from A" });
  const changes = [
    { target: "js", html: "if(2<3) alert('✓')" },
    { target: "a", html: "edited on behalf of A" },
    { target: "css", html: "#a{opacity:.8}" },
  ];
  const saved = store.edit("ws", "B", { op: "patch_many", base: 2, reason: "sync", changes });
  assert.equal(saved.version, 4);
  const doc = store.read("ws");
  for (const v of changes) assert.equal(part(doc.html, v.target).content, v.html);
  assert.equal(part(doc.html, "b").content, "from A");
  assert.equal(doc.author, "B");
  assert.equal(doc.target, "js #a #css");
  assert.equal(doc.base, 2);
  assert.equal(doc.parent, 3);
  const dir = temp(t);
  const { token } = projectStatus(store, "ws", dir);
  project(store, "ws", "A", dir, { op: "project", action: "export", history: true, token, base: 4 });
  const tok = projectStatus(store, "new", dir).token;
  project(store, "new", "A", dir, { op: "project", action: "import", history: true, token: tok, base: 0 });
  assert.deepEqual(store.read("ws"), store.read("new"));
});
test("a conflicting common script prevents every change and retains the entire draft", (t) => {
  const store = fixture(t);
  store.edit("ws", "A", { ...start, base: 1, html: html + '<style id="css"></style><script id="js">1</script>' });
  store.edit("ws", "Alice", { ...change, base: 2, target: "js", html: "2" });
  const changes = [
    { target: "a", html: "not saved" },
    { target: "css", html: "a{}" },
    { target: "js", html: "3" },
  ];
  const res = rejected(store.edit("ws", "Bob", { op: "patch_many", base: 2, reason: "sync", changes }));
  assert.match(res.conflict, /#js.*Alice/);
  assert.match(res.advice, /#js-a/);
  const draft = draftOf(store, "ws", res);
  assert.deepEqual(draft.changes, changes);
  assert.equal(draft.html, undefined);
  assert.equal(store.head("ws"), 3);
  assert.equal(part(store.read("ws").html, "a").content, "one");
  assert.equal(part(store.read("ws").html, "css").content, "");
  assert.equal(part(store.read("ws").html, "js").content, "2");
});
test("batch rejects overlapping, duplicate, and escaping targets and drafts new collisions on rebase", (t) => {
  const store = fixture(t);
  const first = { target: "a", html: "A" };
  const patch = (second: typeof first) =>
    store.edit("ws", "B", { op: "patch_many", base: 1, reason: "sync", changes: [first, second] });
  assert.throws(() => patch(first), /overlapping/);
  assert.throws(() => patch({ target: "page", html: "x" }), /overlapping/);
  assert.throws(() => patch({ target: "b", html: "</section>escape" }));
  assert.equal(store.head("ws"), 1);
  store.edit("ws", "A", { ...change, html: '<p id="new">a</p>' });
  const res = rejected(store.edit("ws", "B", { ...change, target: "b", html: '<p id="new">b</p>' }));
  assert.match(res.conflict, /Duplicate/);
  assert.equal(store.head("ws"), 2);
  assert(res.draft.id);
});
test("experiment reports have their own optimistic versions, are scoped, and stay out of Git and frame data", (t) => {
  const store = fixture(t);
  const run = {
    op: "experiment",
    id: "run1",
    topic: "topic1",
    stage: "train",
    status: "running",
    base: 0,
    title: "test run",
    note: "internal-only",
  } as const;
  const result = store.run("ws", "a", run);
  assert.equal(result.runs[0].version, 1);
  assert.equal(store.runCursor("ws"), 1);
  assert.equal(store.runCursor("other"), 0);
  assert(store.run("ws", "b", run).conflict);
  store.run("ws", "b", { ...run, status: "completed", base: 1, note: "loss=0.45" });
  assert.deepEqual(
    store.run("ws", "u", { op: "experiments", id: "run1" }).runs.map((s) => s.status),
    ["completed", "running"],
  );
  assert.deepEqual(
    store.run("ws", "u", { op: "experiments" }).runs.map((s) => s.status),
    ["completed"],
  );
  assert.deepEqual(store.run("other", "u", { op: "experiments" }).runs, []);
  assert.equal(store.head("ws"), 1);
  assert.deepEqual(store.data("ws").data, []);
  assert.throws(() => parseAction({ ...run, status: "successMaybe" }));
  const dir = temp(t);
  const { token } = projectStatus(store, "ws", dir);
  project(store, "ws", "a", dir, { op: "project", action: "export", token, base: 1, history: true });
  for (const f of ["board.html", "history.jsonl"])
    assert(!readFileSync(join(dir, ".paseo-workboard", f), "utf-8").includes("internal-only"));
});
test("pagination returns one latest snapshot per run and all changes for one run", (t) => {
  const store = fixture(t);
  const run = {
    op: "experiment",
    id: "run1",
    topic: "topic1",
    stage: "test",
    status: "running",
    base: 0,
    title: "test",
    note: "x",
  } as const;
  for (let i = 0; i < 55; i++) {
    store.run("ws", "B", { ...run, id: "X" + i });
    store.run("ws", "A", { ...run, base: i });
  }
  for (const id of [undefined, "run1"]) {
    const one = store.experiments("ws", id);
    assert.equal(one.more, true);
    assert.equal(one.runs.length, 50);
    const two = store.experiments("ws", id, one.runs.at(-1)!.seq);
    const all = [...one.runs, ...two.runs];
    assert.equal(two.more, false);
    assert.equal(new Set(all.map((r) => (id ? r.version : r.id))).size, id ? 55 : 56);
  }
});

test("first question stays linked when another agent completes the experiment and survives restart", (t) => {
  const file = join(temp(t), "old.sqlite");
  const db = new Store(file);
  const first = {
    op: "experiment",
    id: "test",
    topic: "training",
    title: "experiment",
    stage: "train",
    base: 0,
    status: "running",
    note: "launch",
  } as const;
  const source = { agentId: "a", epoch: "e", seq: 10, messageId: "question-only" };
  const run = db.experiment("ws", "a", first, source).runs[0];
  assert.equal(run.linkVersion, 1);
  assert(db.experiment("ws", "b", first, { ...source, agentId: "b" }).conflict);
  db.experiment("ws", "b", { ...first, base: 1, status: "completed" }, { ...source, agentId: "b" });
  db.experiment("other", "b", first);
  db.close();
  const saved = new Store(file);
  t.after(() => saved.close());
  assert.deepEqual(saved.experiments("ws").runs[0].source, source);
  assert.equal(saved.experiments("other").runs[0].source, undefined);
  assert.equal(saved.experiments("ws", "test").runs[0].author, "b");
  assert.equal(saved.experiments("ws", "test").runs[0].version, 2);
  assert(!JSON.stringify(saved.data("ws")).includes("question-only"));
});

test("linking an unlinked run uses a separate optimistic version and leaves HTML and result history intact", (t) => {
  const db = fixture(t);
  db.run("ws", "a", {
    op: "experiment",
    id: "test",
    topic: "training",
    title: "experiment",
    stage: "test",
    base: 0,
    status: "completed",
    note: "ok",
  });
  const before = db.runCursor("ws");
  const link = {
    op: "link",
    id: "test",
    source: { agentId: "a", epoch: "e", seq: 10, messageId: "local-only" },
    base: 0,
  } as const;
  assert.throws(() => db.run("other", "b", link));
  assert.equal(db.run("ws", "a", link).runs[0].linkVersion, 1);
  assert(db.runCursor("ws") > before);
  assert(db.run("ws", "b", link).conflict);
  const current = db.run("ws", "b", { ...link, base: 1, source: { ...link.source, agentId: "b" } }).runs[0];
  assert.equal(current.linkVersion, 2);
  assert.equal(current.source!.agentId, "b");
  assert.equal(current.version, 1);
  assert.equal(db.head("ws"), 1);
  assert.equal(db.experiments("ws", "test").runs.length, 1);
  assert.throws(() => parseAction({ ...link, source: { ...link.source, seq: -1 } }));
  const dir = temp(t);
  const { token } = projectStatus(db, "ws", dir);
  project(db, "ws", "a", dir, { op: "project", action: "export", base: 1, token, history: true });
  for (const name of ["board.html", "history.jsonl"])
    assert(!readFileSync(join(dir, ".paseo-workboard", name), "utf8").includes("local-only"));
});
