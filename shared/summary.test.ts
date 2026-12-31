import assert from "node:assert/strict";
import test from "node:test";
import type { Plan, Turn } from "./journal.ts";
import type { Run } from "./protocol.ts";
import { overview } from "./summary.ts";

const current: Turn = {
  at: "2026-01-01",
  key: "t",
  agent: "a",
  prompt: "private question",
  answers: [{ seq: 2, at: "2026-01-01", user: false, text: "Short result. Extra details." }],
  stages: [],
};
const plan: Plan = {
  at: "2026-01-02",
  seq: 3,
  items: [
    { text: "finished", completed: true },
    { text: "next <script>bad()</script>", completed: false, status: "in_progress" },
  ],
};
test("built-in summary shows measured progress, excludes prompt when there is a plan, and escapes markup", () => {
  const text = overview([current], plan, [], false, false);
  assert.match(text, /50%/);
  assert.match(text, /1 \/ 2 tasks complete/);
  assert.match(text, /&lt;script&gt;/);
  assert.doesNotMatch(text, /private question|<script>|Extra details/);
});
test("no progress is invented or carried into another task, and the idle summary stays short", () => {
  for (const p of [undefined, { ...plan, at: "2025-12-31" }]) {
    const text = overview([current], p, [], false, false);
    assert.doesNotMatch(text, /role="progressbar"|Extra details|private question/);
    assert.match(text, /Short result/);
  }
  assert.match(overview([], undefined, [], false, false), /Start a chat/);
});
test("running experiments rank first with at most three rows and no raw notes or author IDs", () => {
  const row: Run = {
    at: "2026-01-02",
    author: "alice",
    seq: 3,
    version: 2,
    topic: "sample",
    title: "test",
    id: "a",
    note: "private observation",
    stage: "test",
    status: "completed",
  };
  const result = overview(
    [],
    undefined,
    [row, row, row, { ...row, title: "still running", status: "running" }],
    false,
    false,
  );
  assert.equal(result.match(/data-workboard-experiment="a"/g)?.length, 4);
  assert.equal(result.match(/still running/g)?.length, 1);
  const both = overview(
    [],
    undefined,
    [
      { ...row, status: "running" },
      { ...row, status: "running" },
    ],
    false,
    false,
  );
  assert.match(both, /<h2>Running<\/h2>/);
  assert.match(both, /<small class="running">Running<\/small>/);
  assert.doesNotMatch(result, /alice|private observation/);
  assert.equal(result.match(/class="row"/g)?.length, 3);
});

test("the small overview features at most one experiment and leaves older work to the full page", () => {
  const rows = ["one", "two", "three"].map((id) => ({ id, title: id, stage: "test", status: "running" }) as Run);
  const turn = { ...current, answers: [{ ...current.answers[0], text: "Earlier finding" }] };
  const summary = overview([current, turn], undefined, rows, false, false, false, true);
  assert.equal(summary.match(/data-workboard-experiment/g)?.length, 1);
  assert.doesNotMatch(summary, /Earlier finding|Earlier work/);
  const detail = overview([current, turn], undefined, rows, false, false);
  assert.equal(detail.match(/data-workboard-experiment/g)?.length, 3);
  assert.match(detail, /Earlier finding/);
});
test("earlier replies are listed the same way in every language", () => {
  const replies = ["\ud655\uc778\ud558\uaca0\uc2b5\ub2c8\ub2e4.", "I will check that next."];
  const earlier = replies.map((text) => ({ ...current, answers: [{ ...current.answers[0], text }] }));
  const page = overview([current, ...earlier], undefined, [], false, false);
  for (const text of replies) assert(page.includes(text));
});
test("a task reported as completed by status alone counts as done", () => {
  const items: Plan["items"] = [
    { text: "a", completed: false, status: "completed" },
    { text: "b", completed: false },
  ];
  assert.match(overview([], { ...plan, items }, [], false, false), /1 \/ 2 tasks complete/);
});
