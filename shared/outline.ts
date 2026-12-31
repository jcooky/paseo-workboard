import { questionIndex, type Turn } from "./journal.ts";
import type { Question } from "./protocol.ts";

export type Jump = { seq: number; messageId?: string; position: number; count: number };

// A preview starts mid-conversation. Only a complete feed has reliable question numbers.
export function locateQuestion(agentId: string, items: Turn[], source: Question): Jump | undefined {
  const questions = items.filter((item) => item.question);
  const index = questionIndex(agentId, questions, source);
  if (index < 0) return;
  return {
    seq: source.seq,
    messageId: questions[index].question?.messageId,
    position: index + 1,
    count: questions.length,
  };
}

// Paseo groups a long prompt index into proportional ranges. Only use the range
// to open a picker. The final selection must still match the original sequence.
export function rangeIndex(position: number, count: number, ranges: number) {
  if (position < 1 || position > count || ranges < 1 || ranges >= count) return;
  return Math.ceil((position * ranges) / count) - 1;
}
