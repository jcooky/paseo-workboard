import assert from "node:assert/strict";
import test from "node:test";
import type { Feed } from "../shared/activity.ts";
import { followFeed, limiter } from "./feed.ts";

type Timeline = Parameters<typeof followFeed>[1];
const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

function chat(t: test.TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const state = { text: "first", reads: 0, open: 0, connections: 0, refuse: false, feed: { items: [] } as Feed };
  let listener: ((message: { event: unknown }) => void) | undefined;
  const timeline = {
    async refetch() {
      state.reads++;
      const entries = [
        { seqStart: 1, seqEnd: 1, timestamp: "2026-01-01", item: { type: "user_message", text: state.text } },
      ];
      return { epoch: "e", entries, hasOlder: false, startCursor: null, endCursor: { epoch: "e", seq: 1 } };
    },
    subscribe(next: typeof listener) {
      state.connections++;
      state.open++;
      listener = next;
      const stop = () => void state.open--;
      return Object.assign(stop, { ready: state.refuse ? Promise.reject(Error("offline")) : Promise.resolve() });
    },
  } as unknown as Timeline;
  const stop = followFeed("agent", timeline, limiter(3), (patch) => Object.assign(state.feed, patch));
  t.after(stop);
  return {
    state,
    stop,
    emit: (type: string, item?: object) => listener?.({ event: { type, item } }),
    async wait(ms: number) {
      t.mock.timers.tick(ms);
      await settled();
    },
  };
}
const message = { type: "assistant_message" };

test("a connected chat is read at once, and a burst of messages causes one more read", async (t) => {
  const { state, emit, wait } = chat(t);
  await settled();
  assert.equal(state.reads, 1);
  assert.equal(state.feed.items[0].prompt, "first");
  assert.equal(state.feed.loading, false);
  state.text = "second";
  for (let i = 0; i < 5; i++) emit("timeline", message);
  await wait(1599);
  assert.equal(state.reads, 1);
  await wait(1);
  assert.equal(state.reads, 2);
  assert.equal(state.feed.items[0].prompt, "second");
});
test("tool calls and turn events update the status line without waiting for a read", async (t) => {
  const { state, emit } = chat(t);
  await settled();
  emit("timeline", { type: "tool_call", status: "running", detail: { type: "shell" } });
  assert.equal(state.feed.action, "Running a command");
  emit("timeline", { type: "tool_call", status: "completed", detail: { type: "shell" } });
  assert.equal(state.feed.action, undefined);
  emit("turn_failed");
  assert.equal(state.feed.outcome, "failed");
  emit("timeline", { type: "user_message" });
  assert.equal(state.feed.outcome, undefined);
  assert.equal(state.feed.switching, true);
  assert.equal(state.reads, 1);
});
test("a replaced history clears the feed until it has been read again", async (t) => {
  const { state, emit, wait } = chat(t);
  await settled();
  state.text = "rewritten";
  emit("replacement");
  assert.equal(state.feed.items.length, 0);
  assert.equal(state.feed.loading, true);
  await wait(1600);
  assert.equal(state.feed.items[0].prompt, "rewritten");
});
test("a lost connection keeps the feed, reports it and reconnects", async (t) => {
  const { state, emit, wait } = chat(t);
  await settled();
  emit("error");
  assert.equal(state.open, 0);
  assert.equal(state.feed.error, "Reconnecting to live updates");
  assert.equal(state.feed.items.length, 1);
  await wait(10_000);
  assert.equal(state.connections, 2);
  await wait(1600);
  assert.equal(state.feed.error, undefined);
});
test("stopping ends the subscription and every pending timer", async (t) => {
  const { state, stop, emit, wait } = chat(t);
  await settled();
  emit("timeline", message);
  stop();
  await wait(60_000);
  assert.deepEqual([state.open, state.reads, state.connections], [0, 1, 1]);
});
test("the limiter never exceeds its maximum and runs everything, even after a failure", async () => {
  const limit = limiter(3);
  let running = 0;
  let highest = 0;
  const task = async (i: number) => {
    highest = Math.max(highest, ++running);
    await settled();
    running--;
    if (i === 2) throw Error("failed");
    return i;
  };
  const results = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => limit(() => task(i))));
  assert.equal(highest, 3);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 19);
});
