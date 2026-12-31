import assert from "node:assert/strict";
import test from "node:test";
import { type Message, turns } from "./journal.ts";
import { locateQuestion, rangeIndex } from "./outline.ts";

const row = (seq: number, user: boolean): Message => ({ seq, text: "same", at: "now", user, messageId: "m" + seq });
const items = turns("host/a", [row(1, false), row(3, true), row(4, false), row(7, true)], "e");
const source = { agentId: "a", seq: 7, epoch: "e", messageId: "m7" };
test("jump positions count user questions only, including when a feed starts with an orphan response", () => {
  assert.deepEqual(locateQuestion("a", items, source), { position: 2, count: 2, seq: 7, messageId: "m7" });
  assert.deepEqual(locateQuestion("a", items, { ...source, seq: 3, messageId: undefined }), {
    position: 1,
    count: 2,
    seq: 3,
    messageId: "m3",
  });
});
test("jump never substitutes a same-worded prompt in another chat, epoch or message", () => {
  assert.equal(locateQuestion("b", items, source), undefined);
  for (const patch of [{ epoch: "other" }, { seq: 3 }, { messageId: "m8" }, { seq: 4, messageId: undefined }])
    assert.equal(locateQuestion("a", items, { ...source, ...patch }), undefined);
  assert.equal(locateQuestion("a", [], source), undefined);
});

test("find the exact group of a one-based question even with uneven groups", () => {
  for (const count of [25, 48, 73, 300, 1025]) {
    for (let i = 0; i < 24; i++) {
      for (
        let position = Math.floor((i * count) / 24) + 1;
        position <= Math.floor(((i + 1) * count) / 24);
        position++
      ) {
        assert.equal(rangeIndex(position, count, 24), i);
      }
    }
  }
  assert.equal(rangeIndex(0, 30, 24), undefined);
  assert.equal(rangeIndex(31, 30, 24), undefined);
  assert.equal(rangeIndex(11, 14, 24), undefined);
});
