import { parse, type DefaultTreeAdapterMap } from "parse5";
import { createTwoFilesPatch } from "diff";
import { LIMIT } from "../shared/protocol.ts";

type Bounds = { start: number; end: number; inner: number; close: number };
export function regions(html: string) {
  if (html.length > LIMIT || Buffer.byteLength(html) > LIMIT || html.includes("\0"))
    throw Error("HTML은 UTF-8 256 KiB 이내여야 합니다.");
  const parsed = parse(html, { sourceCodeLocationInfo: true });
  const ids = new Map<string, Bounds>();
  const todo: DefaultTreeAdapterMap["node"][] = [parsed];
  while (todo.length) {
    const node = todo.pop()!;
    if ("childNodes" in node) for (const child of node.childNodes) todo.push(child);
    if (!("attrs" in node)) continue;
    const id = node.attrs.find((a) => a.name === "id")?.value;
    if (!id) continue;
    if (ids.has(id)) throw Error("중복된 element id: " + id);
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
    throw Error("#" + id + "에 명시적인 시작 태그와 닫는 태그가 필요합니다. workboard_read로 현재 ID를 확인하세요.");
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
      throw Error("중복되거나 겹치는 대상입니다. #" + list[i - 1].target + " / #" + list[i].target);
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
      throw Error("대상 요소를 벗어나는 HTML입니다. #" + r.target + " 안쪽만 교체하세요.");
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
  if (!result) return "변경량이 큽니다. 두 버전의 원본을 비교하세요.";
  return result.length > 32000 ? result.slice(0, 32000) + "\n… 원본에서 나머지 차이 확인" : result;
}
