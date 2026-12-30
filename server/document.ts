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
export function part(html: string, id: string) {
  const range = regions(html).get(id);
  if (!range || range.close < range.inner)
    throw Error("#" + id + "에 명시적인 시작 태그와 닫는 태그가 필요합니다. workboard_read로 현재 ID를 확인하세요.");
  return { ...range, outer: html.slice(range.start, range.end), content: html.slice(range.inner, range.close) };
}
export function patch(html: string, id: string, content: string) {
  const r = part(html, id);
  const next = html.slice(0, r.inner) + content + html.slice(r.close);
  const after = part(next, id);
  if (after.inner !== r.inner || after.content !== content)
    throw Error("대상 요소를 벗어나는 HTML입니다. #" + id + " 안쪽만 교체하세요.");
  return next;
}
export function compare(a: string, b: string, from: number, to: number) {
  const result = createTwoFilesPatch("v" + from, "v" + to, a, b, "", "", {
    context: 2,
    timeout: 150,
    maxEditLength: 4000,
  });
  if (!result) return "변경량이 큽니다. 두 버전의 원본을 비교하세요.";
  return result.length > 32000 ? result.slice(0, 32000) + "\n… 원본에서 나머지 차이 확인" : result;
}
