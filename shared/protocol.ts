import { z } from "zod";

export const buildLabel = "v0.1.0-r10";
export const LIMIT = 256 * 1024;
const version = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const base = version.describe("Version you read. Use 0 only for the first save.");
const reason = z.string().trim().min(1).max(240);
const target = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[^\s#]+$/)
  .describe("Unique static element id, without #");
const html = z.string().max(LIMIT);
// Names chosen by agents for runs and live data channels.
export const slug = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/);
const identifier = z.string().min(1).max(512);
export const question = z.object({
  agentId: identifier,
  epoch: identifier,
  seq: version,
  messageId: identifier.optional(),
});
export type Question = z.infer<typeof question>;
export const ops = {
  progress: z.object({
    phase: z.enum(["start", "step", "blocked", "finish"]),
    text: z
      .string()
      .trim()
      .min(1)
      .max(140)
      .regex(/^[^\r\n]+$/)
      .describe("One short, user-facing action or outcome"),
    done: version.optional().describe("Actual completed items, only with total"),
    total: version.positive().optional().describe("Known item count, only with done"),
  }),
  read: z.object({
    version: version.optional(),
    target: target.optional(),
    draft: version.positive().optional(),
    guide: z.boolean().optional(),
  }),
  write: z.object({ base, reason, html }),
  patch: z.object({
    base,
    reason,
    target,
    html: html.describe("Replacement inner HTML, without the enclosing element"),
  }),
  patch_many: z.object({ base, reason, changes: z.array(z.object({ target, html })).min(1).max(16) }),
  experiment: z.object({
    id: slug.describe("Stable, workspace-wide run ID"),
    base: version.describe("Last version for this run ID. Start at 0."),
    topic: z.string().trim().min(1).max(120),
    title: z.string().trim().min(1).max(160),
    stage: z.enum(["train", "inference", "test", "other"]),
    status: z.enum(["planned", "running", "completed", "failed", "canceled"]),
    note: z.string().trim().min(1).max(600),
  }),
  link: z.object({
    id: slug,
    base: version.describe("Current question linkVersion, or 0 if unlinked. Independent of run updates."),
    source: question,
  }),
  experiments: z.object({ id: slug.optional(), before: version.optional() }),
  history: z.object({ before: version.optional(), limit: z.number().int().min(1).max(50).optional() }),
  diff: z.object({ from: version, to: version.optional() }),
  restore: z.object({ base, reason, version: version.positive() }),
  publish: z.object({
    channel: slug,
    base: version.describe("Channel version, independent of HTML"),
    json: z.string().max(16384),
  }),
  data: z.object({ channel: slug.optional(), version: version.optional() }),
  project: z.object({
    action: z.enum(["status", "export", "import"]),
    base: version.optional(),
    token: z.string().max(100).optional(),
    history: z.boolean().optional(),
    reason: reason.optional(),
  }),
};
export type Name = keyof typeof ops;
export type Op<K extends Name = Name> = { [P in K]: { op: P } & z.infer<(typeof ops)[P]> }[K];
export type Action = Op;
export const actionSchema = z.discriminatedUnion(
  "op",
  Object.entries(ops).map(([op, input]) => z.object({ ...input.shape, op: z.literal(op) })) as unknown as [z.ZodObject],
) as unknown as z.ZodType<Action, Action>;
export const parseAction = (input: unknown) => actionSchema.parse(input);

// A batch edit stores its targets in one column. IDs contain neither spaces nor "#".
export const joinTargets = (targets: string[]) => targets.join(" #");
export const splitTargets = (target: string) => (target ? target.split(" #") : []);
export type Stamp = {
  version: number;
  parent: number;
  base: number;
  at: string;
  author: string;
  reason: string;
  target: string;
};
export type Draft = {
  id: number;
  base: number;
  head: number;
  at: string;
  author: string;
  reason: string;
  target: string;
  cause: string;
};
export type Signal = { channel: string; version: number; at: string; author: string; value: unknown };
export type Run = Omit<z.infer<typeof ops.experiment>, "base"> & {
  source?: Question;
  linkVersion?: number;
  seq: number;
  version: number;
  author: string;
  at: string;
};
export const statusLabels: Record<Run["status"], string> = {
  planned: "Planned",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  canceled: "Canceled",
};
export type Progress = z.infer<typeof ops.progress> & { author: string; at: string };

type Region = { target: string; html: string };
// Every reply carries the current HTML revision.
type Reply<T> = { version: number; conflict?: undefined } & T;
type Conflict<T = unknown> = { version: number; conflict: string; advice: string } & T;

export type BoardPage = Reply<{ html: string; at: string; author: string; ids: string[] }>;
export type DraftPage = Reply<
  { draft: Draft } & ({ html: string; changes?: undefined } | { changes: Region[]; html?: undefined })
>;
export type EditConflict = Conflict<{ draft: Draft; diff: string }>;
export type Edited = Reply<{ summary: string; at?: string; author?: string }> | EditConflict;
type Recorded = Reply<{ runs: Run[] }> | Conflict<{ runs: Run[] }>;
export type ProjectStatus = Reply<{ file: boolean; history: boolean; token: string }>;
export type ProjectSaved = Reply<{ summary: string }> | Conflict | Edited;
export type Results = {
  progress: Reply<{ progress: Progress[] }>;
  read: (BoardPage | DraftPage) & { guide?: string };
  write: Edited;
  patch: Edited;
  patch_many: Edited;
  restore: Edited;
  experiment: Recorded;
  link: Recorded;
  experiments: Reply<{ runs: Run[]; more: boolean }>;
  history: Reply<{ versions: Stamp[]; drafts: Draft[] }>;
  diff: Reply<{ diff: string }>;
  data: Reply<{ data: Signal[] }>;
  publish: Reply<{ data: Signal[] }> | Conflict<{ data: Signal[] }>;
  project: ProjectStatus | ProjectSaved;
};
export type Result<K extends Name = Name> = Results[K];
// Some operations reply differently depending on their input.
export type ResultOf<A extends Action> = A extends { op: "project" }
  ? A extends { action: "status" }
    ? ProjectStatus
    : ProjectSaved
  : A extends { op: "read" }
    ? A extends { draft: number }
      ? DraftPage
      : BoardPage
    : Results[A["op"]];
// Unchanged channels and progress lines are left out when the cursor matches.
export type Poll = Reply<{ cursor: number; runCursor: number; data?: Signal[]; progress?: Progress[] }>;
