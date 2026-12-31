import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cardSchema,
  initialSections,
  latestPlan,
  layoutSchema,
  move,
  readBoard,
  stageAfter,
  LAYOUT,
  PREFIX,
} from "./board.ts";
import { progress } from "./progress.ts";

test("empty board starts with the five built-in sections", () => {
  const board = readBoard({});
  assert.deepEqual(
    board.sections.map((s) => s.kind),
    ["history", "research", "todo", "plan", "note"],
  );
  assert.deepEqual(board.entries, []);
});
test("independent item keys preserve other plugins, and fields missing from short agent writes default safely", () => {
  const data = {
    unrelated: { keep: true },
    [PREFIX + "a"]: { title: "A", section: "research", agentId: "a1" },
    [PREFIX + "b"]: { title: "B", section: "todo" },
  };
  const { entries } = readBoard(data);
  assert.equal(entries.length, 2);
  assert.equal(entries[1].card.agentId, "a1");
  assert.equal(entries[0].card.stage, "inbox");
  assert.deepEqual(
    readBoard({ ...data, [PREFIX + "b"]: { ...entries[0].card, stage: "done" } }).entries[1],
    entries[1],
  );
  assert.deepEqual(data.unrelated, { keep: true });
});
test("hidden custom lists keep their cards across rename and reorder", () => {
  const extra = { kind: "note", id: "papers", title: "Reading list", hidden: true };
  const sections = move([extra, ...initialSections], 0, 1);
  const board = readBoard({ [LAYOUT]: sections, [PREFIX + "a"]: { section: "papers", title: "References" } });
  assert.equal(board.sections[1].hidden, true);
  assert.equal(board.entries[0].card.section, "papers");
  assert.equal(move(sections, 0, -1), sections);
  assert.deepEqual(move(sections, 1, -1)[0], extra);
});
test("malformed, duplicate and unknown sections are isolated", () => {
  assert(!layoutSchema.safeParse([...initialSections, initialSections[0]]).success);
  const data = {
    [LAYOUT]: [],
    [PREFIX + "1"]: { title: "", section: "todo" },
    [PREFIX + "2"]: { title: "A", section: "unknown" },
    [PREFIX + "3"]: { title: "B", section: "note" },
  };
  const board = readBoard(data);
  assert(!board.layoutValid);
  assert.equal(board.invalid, 2);
  assert.equal(board.entries.length, 1);
  assert.deepEqual(data[LAYOUT], []);
});
test("trim, bound fields and accept only HTTP(S) sources", () => {
  const card = { title: "  Reading  ", section: "research" };
  for (const url of ["https://example.com/a", "http://localhost:9000/a", ""])
    assert.equal(cardSchema.parse({ ...card, url }).title, "Reading");
  for (const url of ["javascript:alert(1)", "file:///tmp/example", "https://", "data:,abc", "https://example.org/ a"])
    assert(!cardSchema.safeParse({ ...card, url }).success);
  assert(!cardSchema.safeParse({ ...card, body: "a".repeat(4001) }).success);
  assert(!cardSchema.safeParse({ ...card, title: "   " }).success);
});
test("research stage cycles without losing a card", () => {
  assert.equal(stageAfter("inbox"), "active");
  assert.equal(stageAfter("active"), "done");
  assert.equal(stageAfter("done"), "inbox");
});
test("Progress skips excluded work and reserves 100 for settled tickets", () => {
  assert.equal(progress([]).percent, 0);
  const tickets = [
    { id: "a", status: "done" },
    { id: "b", status: "skipped" },
    { id: "c", status: "working", progress: { percent: 50 } },
  ] as const;
  assert.equal(progress([...tickets]).percent, 75);
  assert.equal(progress([tickets[0], tickets[1]]).percent, 100);
  assert.equal(progress([{ id: "x", status: "working", progress: { percent: 100 } }]).percent, 99);
  assert.equal(progress([tickets[0], tickets[0], { id: "d", status: "not_started" }]).percent, 67);
});
test("only the most recent todo event supplies plan data, including when cleared", () => {
  const items = [{ text: "review", completed: true }];
  const old = { item: { type: "todo", items } },
    chat = { item: { type: "user_message" } };
  assert.deepEqual(latestPlan([old, chat]), items);
  assert.deepEqual(latestPlan([old, chat, { item: { type: "todo", items: [] } }]), []);
  assert.deepEqual(latestPlan([chat]), []);
});
