import { createTwoFilesPatch } from "diff";
import { type DefaultTreeAdapterMap, parse } from "parse5";
import { LIMIT } from "../shared/protocol.ts";

type Bounds = { start: number; end: number; inner: number; close: number };
export function regions(html: string) {
  if (html.length > LIMIT || Buffer.byteLength(html) > LIMIT || html.includes("\0"))
    throw Error("HTML must fit within 256 KiB when encoded as UTF-8.");
  const parsed = parse(html, { sourceCodeLocationInfo: true });
  const ids = new Map<string, Bounds>();
  const todo: DefaultTreeAdapterMap["node"][] = [parsed];
  while (todo.length) {
    const node = todo.pop()!;
    if ("childNodes" in node) for (const child of node.childNodes) todo.push(child);
    if (!("attrs" in node)) continue;
    const id = node.attrs.find((a) => a.name === "id")?.value;
    if (!id) continue;
    if (ids.has(id)) throw Error("Duplicate element ID: " + id);
    const loc = node.sourceCodeLocation;
    if (!loc?.startTag) continue;
    ids.set(id, {
      start: loc.startOffset,
      end: loc.endOffset,
      inner: loc.startTag.endOffset,
      close: loc.endTag?.startOffset ?? -1,
    });
  }
  return ids;
}
export function part(html: string, id: string, index = regions(html)) {
  const range = index.get(id);
  if (!range || range.close < range.inner)
    throw Error("#" + id + " needs explicit opening and closing tags. Check the current IDs with workboard_read.");
  return { ...range, outer: html.slice(range.start, range.end), content: html.slice(range.inner, range.close) };
}
type Change = { target: string; html: string };
export function ranges(html: string, changes: Change[]) {
  const index = regions(html);
  const list = changes
    .map((change) => ({ ...change, ...part(html, change.target, index) }))
    .sort((a, b) => a.start - b.start);
  for (let i = 1; i < list.length; i++) {
    if (list[i - 1].end > list[i].start)
      throw Error("Duplicate or overlapping targets. #" + list[i - 1].target + " / #" + list[i].target);
  }
  return list;
}
export function replaceParts(html: string, list: ReturnType<typeof ranges>) {
  let next = html;
  for (const r of [...list].reverse()) next = next.slice(0, r.inner) + r.html + next.slice(r.close);
  const index = regions(next);
  let offset = 0;
  for (const r of list) {
    const after = part(next, r.target, index);
    if (after.inner !== r.inner + offset || after.content !== r.html)
      throw Error("HTML extends beyond the target. Replace only the contents of #" + r.target + ".");
    offset += r.html.length - r.content.length;
  }
  return next;
}
export function compare(a: string, b: string, from: number, to: number) {
  const result = createTwoFilesPatch("board.html#" + from, "board.html#" + to, a, b, "", "", {
    context: 2,
    timeout: 150,
    maxEditLength: 4000,
  });
  if (!result) return "The diff is too large. Compare the source of both revisions.";
  return result.length > 32000 ? result.slice(0, 32000) + "\n… Compare the source for the remaining changes." : result;
}
