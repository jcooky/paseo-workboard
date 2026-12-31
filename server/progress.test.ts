import assert from "node:assert/strict";
import test from "node:test";
import { parseAction } from "../shared/protocol.ts";
import { instructions } from "./instructions.ts";
import { Store } from "./state.ts";

test("prompt only asks for available tools, including progress without editing", () => {
  const text = instructions(["workboard_progress"]);
  for (const part of ["workboard_progress", "start", "step", "blocked", "finish"]) assert.ok(text.includes(part));
  assert.doesNotMatch(text, /workboard_read|workboard_experiment/);
  assert.equal(instructions(["workboard_read"]), "");
  assert.doesNotMatch(
    instructions(["workboard_read", "workboard_write", "workboard_patch"]),
    /workboard_progress|patch_many/,
  );
});
test("checkpoints replace only that agent's line, survive reads and stay out of documents and frame channels", (t) => {
  const store = new Store(":memory:");
  t.after(() => store.close());
  const first = { op: "progress", phase: "start", text: "first" } as const;
  store.run("w", "a", first);
  store.run("w", "b", { ...first, text: "second" });
  store.run("other", "a", first);
  store.run("w", "a", { ...first, text: "last", phase: "step", done: 2, total: 3 });
  assert.equal(store.cursor("w"), 3);
  assert.equal(store.progress("w").length, 2);
  assert.equal(store.progress("w").find((p) => p.author === "a")?.done, 2);
  assert.equal(store.progress("w").find((p) => p.author === "b")?.text, "second");
  assert.equal(store.progress("other")[0].text, "first");
  assert.equal(store.head("w"), 0);
  assert.deepEqual(store.data("w"), { version: 0, data: [] });
});
test("invalid or partial counters, empty and multiline strings do not change the board", (t) => {
  const store = new Store(":memory:");
  t.after(() => store.close());
  const event = { op: "progress", text: "Test", phase: "step" } as const;
  for (const extra of [{ done: 2 }, { total: 3 }, { done: 3, total: 2 }])
    assert.throws(() => store.run("w", "a", { ...event, ...extra }));
  for (const extra of [
    { done: -1 },
    { total: 0 },
    { done: 0.5 },
    { text: "   " },
    { text: "hello\nthere" },
    { text: "a".repeat(141) },
  ])
    assert.throws(() => parseAction({ ...event, ...extra }));
  assert.equal(store.cursor("w"), 0);
});
