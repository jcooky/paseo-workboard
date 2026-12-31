import { z } from "zod";

export const LAYOUT = "paseo-workboard.layout";
export const PREFIX = "paseo-workboard.item.";
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
export const sectionSchema = z.object({
  id,
  kind: z.enum(["history", "research", "todo", "plan", "note"]),
  title: z.string().trim().min(1).max(40),
  hidden: z.boolean().default(false),
});
export type Section = z.infer<typeof sectionSchema>;
export const titles = {
  history: "Chat history",
  research: "Research",
  todo: "Tasks",
  plan: "Agent plan",
  note: "Notes",
};
export const initialSections: Section[] = (["history", "research", "todo", "plan", "note"] as const).map((kind) => ({
  id: kind,
  kind,
  title: titles[kind],
  hidden: false,
}));
export const layoutSchema = z
  .array(sectionSchema)
  .min(1)
  .refine((rows) => new Set(rows.map((s) => s.id)).size === rows.length)
  .refine((rows) => initialSections.every((base) => rows.some((s) => s.id === base.id && s.kind === base.kind)));
export const stages = { inbox: "Inbox", active: "Review", done: "Done" };
export type Stage = keyof typeof stages;
export const cardSchema = z.object({
  section: id,
  title: z.string().trim().min(1).max(180),
  body: z.string().trim().max(4000).default(""),
  url: z
    .string()
    .trim()
    .max(2000)
    .refine(
      (value) => !value || (/^https?:\/\/[^\s\\]+$/i.test(value) && z.url().safeParse(value).success),
      "Enter a URL starting with http:// or https://.",
    )
    .default(""),
  stage: z.enum(["inbox", "active", "done"]).default("inbox"),
  agentId: z.string().max(256).default(""),
});
export type Card = z.infer<typeof cardSchema>;
export type Entry = { key: string; card: Card };
export type Change = Record<string, Card | Section[] | null>;

export function uniqueId() {
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

export function readBoard(metadata: Readonly<Record<string, unknown>>) {
  const layout = layoutSchema.safeParse(metadata[LAYOUT] ?? initialSections);
  const sections = layout.success ? layout.data : initialSections;
  const entries: Entry[] = [];
  let invalid = 0;
  for (const [key, value] of Object.entries(metadata)) {
    if (!key.startsWith(PREFIX)) continue;
    const result = cardSchema.safeParse(value);
    if (!result.success || !sections.some((s) => s.id === result.data.section && editable(s))) {
      invalid++;
    } else {
      entries.push({ key, card: result.data });
    }
  }
  entries.sort((a, b) => b.key.localeCompare(a.key));
  return { sections, entries, invalid, layoutValid: layout.success };
}
export function editable(s: Section) {
  return s.kind !== "history" && s.kind !== "plan";
}
export function move<T>(rows: T[], index: number, offset: 1 | -1) {
  const to = index + offset;
  if (to < 0 || to >= rows.length || index < 0 || index >= rows.length) return rows;
  const copy = rows.slice();
  [copy[index], copy[to]] = [copy[to], copy[index]];
  return copy;
}
export function stageAfter(stage: Stage): Stage {
  return stage === "inbox" ? "active" : stage === "active" ? "done" : "inbox";
}
export type Task = { text: string; completed: boolean; status?: "pending" | "in_progress" | "completed" };
export function latestPlan(rows: readonly { item: { type: string; items?: Task[] } }[]) {
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i].item.type === "todo") return rows[i].item.items ?? [];
  }
  return [];
}
