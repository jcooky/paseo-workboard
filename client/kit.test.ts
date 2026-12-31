import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const kit = read("client/kit.css");
const names = (text: string, pattern: RegExp) => new Set(Array.from(text.matchAll(pattern), (match) => match[1]));

test("the agent guide and the example use only classes and states that the kit defines", () => {
  const classes = names(kit, /\.(wb-[a-z]+)/g);
  const states = names(kit, /data-state="([a-z]+)"/g).add("planned");
  const guide = read("skills/paseo-workboard/SKILL.md");
  for (const text of [guide, read("examples/board.html")]) {
    for (const name of names(text, /\b(wb-[a-z]+)/g)) assert(classes.has(name), `${name} is not in the kit`);
    for (const name of names(text, /data-state="([a-z]+)"/g)) assert(states.has(name), `${name} is not a kit state`);
  }
  for (const name of classes) assert(guide.includes(name), `${name} is missing from the guide`);
  for (const name of states) assert(guide.includes("`" + name + "`"), `${name} is missing from the guide`);
});
test("the guide states the size limits that the kit sets", () => {
  const guide = read("skills/paseo-workboard/SKILL.md");
  const limits = names(kit, /(max-(?:width|height): \d+px)/g);
  assert.deepEqual([...limits].sort(), ["max-height: 240px", "max-height: 420px", "max-width: 720px"]);
  for (const limit of limits) assert(guide.includes("`" + limit + "`"), `${limit} is missing from the guide`);
});
test("the kit takes its colors from the theme and leaves pages without it alone", () => {
  assert.doesNotMatch(kit, /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i);
  const rules = kit.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{};]+)\{[^{}]*\}/g);
  for (const [, selector] of rules) assert.match(selector, /\.wb(?![\w-])/, selector.trim());
});
