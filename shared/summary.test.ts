import test from "node:test";
import assert from "node:assert/strict";
import { overview } from "./summary.ts";
import type { Turn, Plan } from "./journal.ts";
import type { Run } from "./protocol.ts";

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
  assert.match(text, /할 일 1 \/ 2/);
  assert.match(text, /&lt;script&gt;/);
  assert.doesNotMatch(text, /private question|<script>|Extra details/);
});
test("no progress is invented or carried into another task, and the idle summary stays short", () => {
  for (const p of [undefined, { ...plan, at: "2025-12-31" }]) {
    const text = overview([current], p, [], false, false);
    assert.doesNotMatch(text, /role="progressbar"|Extra details|private question/);
    assert.match(text, /Short result/);
  }
  assert.match(overview([], undefined, [], false, false), /대화를 시작/);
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
  assert.doesNotMatch(result, /alice|private observation/);
  assert.equal(result.match(/class="row"/g)?.length, 3);
});
