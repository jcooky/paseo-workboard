import assert from "node:assert/strict";
import test from "node:test";
import { actionName, activities, type Feed } from "./activity.ts";
import { turns } from "./journal.ts";
import type { Progress, Run } from "./protocol.ts";

const a = { key: "host:a", id: "a" },
  b = { key: "host:b", id: "b" };
const at = "2026-12-31T00:01:00Z";
function feed(state: Partial<Feed> = {}): Feed {
  return {
    live: { status: "running", provider: "agent", title: "chat", attentionReason: null },
    items: turns(a.key, [{ at, seq: 3, user: true, text: "private message" }], "e"),
    ...state,
  };
}
const note: Progress = { author: "a", phase: "step", at, text: "Review", done: 1, total: 2 };
const plan = {
  at,
  seq: 4,
  items: [
    { text: "Code", completed: true },
    { text: "Test", completed: false, status: "in_progress" as const },
  ],
};
const one = (f: Feed, notes: Progress[] = [], runs: Run[] = []) => activities([a], { [a.key]: f }, notes, runs)[0];
test("running without a plan or report uses only a public status, never chat content or guessed percent", () => {
  const item = one(feed());
  assert.equal(item.label, "Working");
  assert.equal(item.counts, undefined);
  assert.doesNotMatch(JSON.stringify(item), /private/);
  assert.equal(one(feed({ action: actionName("search") })).label, "Searching");
  assert.equal(actionName("private path"), "Using a tool");
  assert.equal(one(feed({ live: { ...feed().live!, attentionReason: "permission" } })).label, "Awaiting approval");
});
test("automatic checklist, experiment fallback and explicit checkpoints with real counts", () => {
  const live = one(feed({ plan }));
  assert.equal(live.text, "Test");
  assert.deepEqual(live.counts, { done: 1, total: 2 });
  assert.equal(
    one(feed(), [], [{ author: a.id, at, status: "running", title: "Validation" } as Run]).text,
    "Validation",
  );
  assert.equal(one(feed({ plan }), [note]).text, note.text);
  assert.equal(
    one(feed({ plan: { ...plan, at: "2026-12-31T00:02:00Z" } }), [{ ...note, done: 3, total: 8 }]).counts?.total,
    2,
  );
});
test("new questions never reuse the old plan or checkpoint, even during a pending query", () => {
  const before = "2026-12-31T00:00:59Z";
  for (const item of [
    one(feed({ plan, switching: true }), [note]),
    one(feed({ plan: { ...plan, at: before } }), [{ ...note, at: before }]),
  ]) {
    assert.equal(item.counts, undefined);
    assert.equal(item.text, "");
  }
});
test("cancel, failure, and idle do not imply success even if work was reported", () => {
  assert.equal(one(feed({ outcome: "failed" }), [{ ...note, phase: "finish" }]).tone, "danger");
  assert.equal(one(feed({ outcome: "canceled" }), [note]).label, "Response stopped");
  assert.equal(one(feed({ outcome: "completed" }), [note]).label, "Last update");
  assert.equal(one(feed({ outcome: "completed" }), [{ ...note, phase: "blocked" }]).label, "Needs attention");
  assert.equal(one(feed({ outcome: "completed" }), [{ ...note, phase: "finish" }]).label, "Result");
  assert.equal(one(feed({ outcome: "completed" })), undefined);
});
test("multiple visible agents keep separate notes, active work outranks old results", () => {
  const both = { [a.key]: feed(), [b.key]: feed() };
  const notes = [note, { ...note, author: "b", text: "Testing" }, { ...note, author: "hidden", text: "secret" }];
  assert.deepEqual(
    activities([a, b], both, notes, []).map((x) => x.text),
    ["Review", "Testing"],
  );
  both[a.key] = feed({ outcome: "completed" });
  assert.deepEqual(
    activities([a, b], both, notes, []).map((x) => x.text),
    ["Testing"],
  );
});

test("the task modal gets the current checklist and drops it on a new question", () => {
  assert.deepEqual(one(feed({ plan })).tasks, plan.items);
  assert.deepEqual(one(feed({ plan, switching: true })).tasks, []);
  assert.deepEqual(one(feed({ plan: { ...plan, at: "2026-12-30T00:00:00Z" } })).tasks, []);
});
