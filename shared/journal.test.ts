import assert from "node:assert/strict";
import test from "node:test";
import {
  experimentAgent,
  latestQuestion,
  matches,
  type Page,
  previewText,
  questionIndex,
  readJournal,
  stages,
  turns,
} from "./journal.ts";

const make = (n: number, text: string, type = "assistant_message") => ({
  seqStart: n,
  seqEnd: n,
  item: { type, text },
  timestamp: new Date(n).toISOString(),
});
const page = (entries: Page["entries"], hasOlder = false): Page => ({
  epoch: "e",
  entries,
  hasOlder,
  startCursor: entries.length ? { epoch: "e", seq: entries[0].seqStart } : null,
  endCursor: entries.length ? { epoch: "e", seq: entries.at(-1)!.seqEnd } : null,
});
test("all older pages are walked and grouped, including a turn split across pages", async () => {
  const p1 = page([
    make(1, "Training experiment", "user_message"),
    make(2, "old answer"),
    make(3, "hidden", "reasoning"),
  ]);
  const p2 = page(
    [make(4, "ignore", "tool_call"), make(5, "Inference complete"), make(6, "next", "user_message")],
    true,
  );
  const p3 = page([make(7, "testing")], true);
  const j = await readJournal(async (o) => (o.direction === "tail" ? p3 : o.cursor?.seq === 7 ? p2 : p1));
  const rows = turns("agent", j.messages);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((r) => r.stages),
    [["train", "inference"], ["test"]],
  );
  assert(matches(rows[0], "old answer"));
  assert(!matches(rows[0], "hidden"));
  assert(!matches(rows[0], "ignore"));
  assert.equal(rows[0].answers.length, 2);
});
test("non-English input still matches stage filters with English labels", () => {
  const samples = [
    ["\ud559\uc2b5", "train"],
    ["\ucd94\ub860", "inference"],
    ["\uac80\uc99d", "test"],
    ["\uc2e4\ud5d8", "other"],
  ] as const;
  for (const [text, stage] of samples) {
    const [row] = turns("agent", [{ seq: 1, at: "2026-01-01", user: true, text }]);
    assert.deepEqual(row.stages, [stage]);
    assert(matches(row, text));
    assert.match(stages[stage], /^[A-Za-z]+$/);
  }
});

test("overlapping live re-fetch replaces streaming text without duplicating rows or losing previous messages", async () => {
  const old = await readJournal(async () => page([make(1, "first", "user_message"), make(2, "half")]));
  const j = await readJournal(async () => page([make(2, "half and more"), make(3, "next", "user_message")], true), old);
  assert.deepEqual(
    j.messages.map((x) => x.text),
    ["first", "half and more", "next"],
  );
  const fresh = await readJournal(
    async () => ({ ...page([make(1, "replacement", "user_message")]), epoch: "replaced" }),
    j,
  );
  assert.equal(fresh.messages.length, 1);
});
test("retired entries, stale cursors, stopped reads, and non-monotone pages", async () => {
  const p = page([make(1, "old", "user_message"), make(2, "retired"), make(4, "updated")]);
  const j = await readJournal(async () => ({ ...p, retirements: [{ seq: 3, retireFromSeq: 2 }] }));
  assert.deepEqual(
    j.messages.map((x) => x.seq),
    [1, 4],
  );
  await assert.rejects(
    readJournal(async () => ({ ...p, hasOlder: true })),
    /earlier chat/,
  );
  await assert.rejects(
    readJournal(async () => ({ ...p, staleCursor: true })),
    /changed/,
  );
  await assert.rejects(
    readJournal(
      async () => p,
      undefined,
      () => false,
    ),
    /canceled/,
  );
});

test("image-only followups cannot hide the latest text, and search can surface an older reply", async () => {
  const p = page([
    make(1, "prompt", "user_message"),
    make(2, "design rationale"),
    make(3, "result"),
    make(4, "![image](file:///private.png)"),
  ]);
  const j = await readJournal(async () => p);
  const turn = turns("a", j.messages)[0];
  assert.equal(previewText(turn, ""), "result");
  assert.equal(previewText(turn, "design"), "design rationale");
  assert.equal(turn.answers[2].text, "[Attached image]");
});

test("a live page with no new todo keeps the plan and a cleared plan stays cleared", async () => {
  const plan = { ...make(2, "", "todo"), item: { type: "todo", items: [{ text: "one", completed: true }] } };
  const initial = await readJournal(async () => page([make(1, "q", "user_message"), plan, make(3, "yes")]));
  const next = await readJournal(async () => page([make(3, "yes"), make(4, "update")], true), initial);
  assert.equal(next.plan?.seq, 2);
  const cleared = await readJournal(
    async () => page([make(4, "update"), { ...make(5, "", "todo"), item: { type: "todo", items: [] } }], true),
    next,
  );
  assert.deepEqual(cleared.plan?.items, []);
});
test("save a locator for the most recent user question, including a steer, without copying conversation text", async () => {
  const p = page([
    make(1, "same", "user_message"),
    make(2, "first"),
    { ...make(3, "same", "user_message"), item: { type: "user_message", text: "same", messageId: "msg3" } },
    make(4, "second"),
    make(5, "hidden", "reasoning"),
  ]);
  const ref = latestQuestion("a", p)!;
  assert.deepEqual(ref, { agentId: "a", epoch: "e", seq: 3, messageId: "msg3" });
  const j = await readJournal(async () => p);
  const group = turns("key", j.messages, j.end?.epoch);
  assert.equal(questionIndex("a", group, ref), 1);
  assert.equal(group[1].answers[0].text, "second");
  assert.equal(questionIndex("b", group, ref), -1);
  assert.equal(questionIndex("a", group, { ...ref, epoch: "replacement" }), -1);
  assert.equal(questionIndex("a", group, { ...ref, messageId: "different" }), -1);
  assert.equal(questionIndex("a", group, { ...ref, seq: 2, messageId: undefined }), -1);
});
test("no guessing across stale pages, retirements, synthetic replies or an unrelated turn", async () => {
  const p = page([make(1, "old", "user_message"), make(2, "response")]);
  for (const flags of [
    { gap: true },
    { reset: true },
    { staleCursor: true },
    { error: "fail" },
    { retirements: [{ seq: 3, retireFromSeq: 1 }] },
  ])
    assert.equal(latestQuestion("a", { ...p, ...flags }), undefined);
  assert.equal(
    latestQuestion("a", { ...p, entries: p.entries.map((r, i) => ({ ...r, turnId: "turn" + i })) }),
    undefined,
  );
  const [orphan] = turns("key", [{ at: "test", seq: 1, text: "answer", user: false }], "e");
  assert.equal(orphan.question, undefined);
  const source = latestQuestion("a", p)!;
  assert.equal(questionIndex("a", [orphan], source), -1);
  const j = await readJournal(async () => ({ ...p, retirements: [{ seq: 3, retireFromSeq: 1 }] }));
  assert.equal(questionIndex("a", turns("key", j.messages, "e"), source), -1);
});

test("open the linked visible conversation by ID even before the prompt index loads", () => {
  const agent = { id: "agent-a", key: "on-this-host" };
  const other = { id: "agent-b", key: "another-agent" };
  const run = { id: "experiment", source: { agentId: agent.id, epoch: "original", seq: 90 } };
  assert.equal(experimentAgent(run.id, [run], [other, agent]), agent);
  assert.equal(experimentAgent(run.id, [run], [other]), undefined);
  assert.equal(experimentAgent(other.id, [run], [other, agent]), undefined);
  assert.equal(experimentAgent("unlinked", [{ id: "unlinked" }], [other, agent]), undefined);
});
