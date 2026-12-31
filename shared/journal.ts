import type { Question, Run } from "./protocol.ts";
export type Task = { text: string; completed: boolean; status?: "pending" | "in_progress" | "completed" };
export const isDone = (task: Task) => task.completed || task.status === "completed";
// Keep the automatic journal separate from exported HTML, job channels and hand-written notes.
export type Cursor = { epoch: string; seq: number };
function visibleText(text: string) {
  return text.replace(/!\[[^\]\n]*\]\([^\n)]*\)/g, "[Attached image]").trim();
}
type Row = {
  seqStart: number;
  seqEnd: number;
  timestamp: string;
  turnId?: string | null;
  item: { type: string; messageId?: string; text?: string; items?: Task[] };
};
export type Page = {
  epoch: string;
  entries: Row[];
  hasOlder: boolean;
  startCursor: Cursor | null;
  endCursor: Cursor | null;
  staleCursor?: boolean;
  reset?: boolean;
  gap?: boolean;
  error?: string | null;
  retirements?: { seq: number; retireFromSeq: number }[];
};
export type Message = { messageId?: string; seq: number; at: string; user: boolean; text: string };
export type Plan = { seq: number; at: string; items: Task[] };
export type Journal = { end: Cursor | null; messages: Message[]; plan?: Plan };
type Fetch = (options: {
  direction: "tail" | "before";
  projection: "projected";
  cursor?: Cursor;
  limit: number;
}) => Promise<Page>;

export async function readJournal(
  fetch: Fetch,
  previous?: Journal,
  alive = () => true,
  preview?: (j: Journal) => void,
): Promise<Journal> {
  const pages: Message[][] = [];
  let cursor: Cursor | undefined,
    end: Cursor | null = null;
  const retired: NonNullable<Page["retirements"]> = [];
  let earlier: Message[] = [];
  let plan: Plan | undefined;
  do {
    if (!alive()) throw Error("Read canceled");
    const p = await fetch({
      direction: cursor ? "before" : "tail",
      projection: "projected",
      cursor,
      limit: !cursor && previous?.end ? 32 : 200,
    });
    if (p.error) throw Error(p.error);
    if (p.gap || p.staleCursor || p.reset || (cursor && p.epoch !== cursor.epoch))
      throw Error("The chat changed. Reload the history.");
    if (!cursor) end = p.endCursor;
    const batch: Message[] = [];
    for (const e of p.entries) {
      if (
        e.item.type === "todo" &&
        (!plan || e.seqStart > plan.seq) &&
        ![...retired, ...(p.retirements ?? [])].some((r) => e.seqStart >= r.retireFromSeq && e.seqStart < r.seq)
      ) {
        plan = { seq: e.seqStart, at: e.timestamp, items: e.item.items ?? [] };
      }
      // Never keep reasoning, tool arguments, output, images, or unrelated metadata.
      if (
        (e.item.type === "user_message" || e.item.type === "assistant_message") &&
        (e.item.text?.trim() || e.item.type === "user_message")
      ) {
        batch.push({
          seq: e.seqStart,
          ...(e.item.messageId && e.item.type === "user_message" ? { messageId: e.item.messageId } : {}),
          at: e.timestamp,
          user: e.item.type === "user_message",
          text: visibleText(e.item.text ?? "") || "Message with attachment",
        });
      }
    }
    pages.push(batch);
    if (p.retirements?.length) retired.push(...p.retirements);
    if (!p.hasOlder) break;
    const start = p.startCursor;
    if (!start || start.epoch !== p.epoch || (cursor && start.seq >= cursor.seq))
      throw Error("Could not locate the earlier chat page.");
    if (previous?.end?.epoch === p.epoch && start.seq <= previous.end.seq && !retired.length) {
      if (!plan && previous.plan && previous.plan.seq < start.seq) plan = previous.plan;
      earlier = previous.messages.filter((m) => m.seq < start.seq);
      break;
    }
    if (!cursor && !retired.length && !previous && batch.length) preview?.({ end, messages: batch, plan });
    cursor = start;
  } while (cursor);
  const rows = [...earlier, ...pages.reverse().flat()];
  return {
    end,
    plan,
    messages: retired.length
      ? rows.filter((m) => !retired.some((r) => m.seq >= r.retireFromSeq && m.seq < r.seq))
      : rows,
  };
}

export type Turn = {
  key: string;
  agent: string;
  at: string;
  prompt: string;
  question?: Omit<Question, "agentId">;
  answers: Message[];
  stages: (keyof typeof stages)[];
};
export const stages = { train: "Training", inference: "Inference", test: "Testing", other: "Other" };
// Keep Korean search terms in the input matchers for existing multilingual chats.
const patterns: [keyof typeof stages, RegExp][] = [
  [
    "train",
    /\ud559\uc2b5|\ud6c8\ub828|\ud30c\uc778\ud29c\ub2dd|\b(?:train(?:ing|ed)?|pretrain(?:ing)?|fine[- ]?tun(?:ing|e))\b/i,
  ],
  ["inference", /\ucd94\ub860|\binfer(?:ence|ring)?\b/i],
  [
    "test",
    /\ud14c\uc2a4\ud2b8|\uac80\uc99d|\ud3c9\uac00|\ubca4\uce58\ub9c8\ud06c|\b(?:tests?|testing|eval(?:uation)?|benchmark|validation)\b/i,
  ],
  ["other", /\uc2e4\ud5d8|\bexperiments?\b/i],
];
export function turns(agent: string, messages: Message[], epoch?: string) {
  const out: Turn[] = [];
  let t: Turn | undefined;
  for (const m of messages) {
    if (m.user || !t) {
      t = {
        key: agent + "/" + m.seq,
        agent,
        at: m.at,
        prompt: m.user ? m.text : "Earlier reply",
        answers: [],
        stages: [],
      };
      if (m.user && epoch) t.question = { epoch, seq: m.seq, ...(m.messageId ? { messageId: m.messageId } : {}) };
      out.push(t);
    }
    if (!m.user) t.answers.push(m);
    for (const [name, re] of patterns) if (!t.stages.includes(name) && re.test(m.text)) t.stages.push(name);
  }
  for (const item of out) if (item.stages.length > 1) item.stages = item.stages.filter((s) => s !== "other");
  return out;
}
export const matches = (turn: Turn, q: string) =>
  !q || turn.prompt.toLowerCase().includes(q) || turn.answers.some((a) => a.text.toLowerCase().includes(q));

export function previewText(turn: Turn, q: string) {
  let fallback = "";
  for (let i = turn.answers.length - 1; i >= 0; i--) {
    const text = turn.answers[i].text;
    if (q) {
      const index = text.toLowerCase().indexOf(q);
      if (index !== -1) return (index > 34 ? "…" : "") + text.slice(Math.max(0, index - 34), index + 240);
    }
    if (!fallback && text.replace(/\[Attached image\]/g, "").trim()) fallback = text;
    if (fallback && !q) break;
  }
  return fallback || turn.answers.at(-1)?.text || "";
}

// A steer can add a second user message to a single provider turn.
export function latestQuestion(agentId: string, page: Page): Question | undefined {
  if (page.error || page.reset || page.staleCursor || page.gap || !page.epoch) return;
  const turn = page.entries.at(-1)?.turnId;
  for (let i = page.entries.length - 1; i >= 0; --i) {
    const row = page.entries[i];
    if (turn && row.turnId && row.turnId !== turn) break;
    if (row.item.type !== "user_message") continue;
    if (page.retirements?.some((r) => row.seqStart >= r.retireFromSeq && row.seqStart < r.seq)) return;
    const { messageId } = row.item;
    return { agentId, epoch: page.epoch, seq: row.seqStart, ...(messageId ? { messageId } : {}) };
  }
}

// Only search the visible workspace agent selected by the caller. Never guess from text or wall time.
export function questionIndex(agentId: string, items: Turn[], source: Question) {
  if (agentId !== source.agentId) return -1;
  return items.findIndex(
    ({ question: q }) =>
      q && q.epoch === source.epoch && q.seq === source.seq && (!source.messageId || q.messageId === source.messageId),
  );
}

// An HTML row may request a run ID only. Resolve it against this workspace's runs and visible refs.
// Opening the conversation is independent of whether its old question is still loaded.
export function experimentAgent<T extends { id: string }>(
  id: string,
  runs: readonly Pick<Run, "id" | "source">[],
  visible: readonly T[],
) {
  const source = runs.find((r) => r.id === id)?.source;
  return source ? visible.find((a) => a.id === source.agentId) : undefined;
}
