import type { usePaseo } from "@getpaseo/plugin/client";
import { actionName, type Feed } from "../shared/activity.ts";
import { errorText } from "../shared/error.ts";
import { readJournal, turns, type Journal } from "../shared/journal.ts";

type Timeline = Pick<ReturnType<ReturnType<typeof usePaseo>["agents"]["ref"]>["timeline"], "refetch" | "subscribe">;
type Limit = <T>(work: () => Promise<T>) => Promise<T>;

const settle = 1600; // Collect a burst of events into one read.
const retryRead = 15_000;
const retryConnection = 10_000;
const reconnecting = "Reconnecting to live updates";

/** Runs at most `max` tasks at once, in the order they were added. */
export function limiter(max: number): Limit {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (work) => {
    if (running >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    running++;
    try {
      return await work();
    } finally {
      running--;
      waiting.shift()?.();
    }
  };
}

const outcomes = { turn_completed: "completed", turn_failed: "failed", turn_canceled: "canceled" } as const;
const replaced = ["replacement", "rewind", "subscription_restored"];
const indexed = ["user_message", "assistant_message", "todo"];

/**
 * Keeps one chat's feed current until the returned function is called. Events say what is
 * happening now and when to read again. The journal itself always comes from a read.
 */
export function followFeed(key: string, timeline: Timeline, limit: Limit, post: (patch: Partial<Feed>) => void) {
  let stopped = false;
  let journal: Journal | undefined;
  // A replaced history makes reads that already started obsolete.
  let generation = 0;
  let reading = false;
  let outdated = false;
  let connected = false;
  let readTimer: ReturnType<typeof setTimeout> | undefined;
  let connectTimer: ReturnType<typeof setTimeout> | undefined;
  let subscription: ReturnType<Timeline["subscribe"]> | undefined;

  const publish = ({ messages, end, plan }: Journal, state: Partial<Feed>) =>
    post({ items: turns(key, messages, end?.epoch), plan, ...state });

  function schedule(delay = settle) {
    outdated = true;
    if (!reading && !readTimer) readTimer = setTimeout(read, delay);
  }
  async function read() {
    clearTimeout(readTimer);
    readTimer = undefined;
    if (stopped || reading) return;
    const started = generation;
    const current = () => !stopped && started === generation;
    outdated = false;
    reading = true;
    try {
      const next = await readJournal(
        (options) =>
          limit(() => {
            if (!current()) throw Error("Read canceled");
            return timeline.refetch(options);
          }),
        journal,
        current,
        (partial) => current() && publish(partial, { loading: true }),
      );
      if (current()) {
        journal = next;
        publish(next, { switching: false, loading: false, error: connected ? undefined : reconnecting });
      }
    } catch (e) {
      if (current()) {
        post({ error: errorText(e), loading: false });
        journal = undefined;
        if (!outdated) readTimer = setTimeout(read, retryRead);
      }
    } finally {
      reading = false;
      if (outdated && !stopped) schedule();
    }
  }
  function connect() {
    connectTimer = undefined;
    try {
      subscription = timeline.subscribe(({ event }) => !stopped && receive(event));
      void subscription.ready.then(() => {
        if (stopped) return;
        connected = true;
        if (!journal && !reading && !readTimer) void read();
        else schedule();
      }, disconnect);
    } catch {
      disconnect();
    }
  }
  function disconnect() {
    if (stopped || connectTimer) return;
    connected = false;
    subscription?.();
    subscription = undefined;
    post({ error: reconnecting });
    // Reading still works without a subscription.
    if (!journal && !reading && !readTimer) schedule();
    connectTimer = setTimeout(connect, retryConnection);
  }
  type TimelineEvent = Parameters<Parameters<Timeline["subscribe"]>[0]>[0]["event"];
  function receive(event: TimelineEvent) {
    if (event.type === "error") return disconnect();
    if (event.type === "timeline" && event.item.type === "tool_call")
      return post({ action: event.item.status === "running" ? actionName(event.item.detail?.type) : undefined });
    if (replaced.includes(event.type)) {
      journal = undefined;
      generation++;
      post({ items: [], plan: undefined, loading: true, action: undefined, outcome: undefined });
      return schedule();
    }
    const asked = event.type === "timeline" && event.item.type === "user_message";
    if (asked || event.type === "turn_started") post({ action: undefined, outcome: undefined, switching: true });
    if (event.type === "turn_completed" || event.type === "turn_failed" || event.type === "turn_canceled")
      post({ action: undefined, outcome: outcomes[event.type] });
    if (event.type.startsWith("turn_") || (event.type === "timeline" && indexed.includes(event.item.type))) schedule();
  }

  connect();
  return () => {
    stopped = true;
    clearTimeout(readTimer);
    clearTimeout(connectTimer);
    subscription?.();
  };
}
