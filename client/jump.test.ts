import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { Jump } from "../shared/outline.ts";
import { cancelJump, markers, type Node, startJump } from "./jump.ts";

const chat = { hostId: "host", id: "a" };
const target: Jump = { seq: 7, messageId: "m7", position: 2, count: 3 };

/** One chat pane. jsdom has no layout, so data-top and data-hidden stand in for it. */
const pane = (outline: string, rows = "") =>
  `<div data-chat-rail-active="true">
    <div data-testid="chat-outline-rail" role="tablist">${outline}</div>
    <div data-testid="agent-chat-scroll">${rows}<i class="marker"></i></div>
  </div>`;
const tick = (seq: number) => `<button role="tab" data-testid="chat-outline-tick-${seq}"></button>`;

function page(t: test.TestContext, body: string, chats = [chat]) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { window } = new JSDOM(body);
  const { document } = window;
  window.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const size = this.closest("[data-hidden]") ? 0 : 20;
    const top = Number(this.dataset.top ?? 0);
    const left = Number(this.dataset.left ?? 0);
    return { width: size, height: size, top, left, right: left + size } as DOMRect;
  };
  const panes = [...document.querySelectorAll("[data-chat-rail-active]")];
  const clicks: string[] = [];
  document.addEventListener("click", ({ target }) => {
    const el = target as HTMLElement;
    const index = panes.findIndex((pane) => pane.contains(el));
    clicks.push((index < 0 ? "" : "pane " + index + " ") + el.dataset.testid);
  });
  document.querySelectorAll(".marker").forEach((el, i) => {
    markers.set(el as unknown as Node, chats[i]);
  });
  const reports: string[] = [];
  t.after(() => {
    cancelJump();
    markers.clear();
  });
  return {
    document,
    clicks,
    reports,
    jump: (to: Jump | undefined = target) =>
      startJump(
        chat,
        () => to,
        (text) => reports.push(text),
      ),
    wait: (ms: number) => t.mock.timers.tick(ms),
  };
}

test("selects the exact question in the outline of the right chat", (t) => {
  const other = { ...chat, id: "b" };
  const p = page(t, pane(tick(7)) + pane(tick(5) + tick(7)), [other, chat]);
  p.jump();
  p.wait(60);
  assert.deepEqual(p.clicks, ["pane 1 chat-outline-tick-7"]);
  assert.deepEqual(p.reports, ["Chat outline / Question 2"]);
});
test("leaves the page alone when the chat is open in two panes, then explains what to select", (t) => {
  const p = page(t, pane(tick(7)) + pane(tick(7)), [chat, chat]);
  p.jump();
  p.wait(3000);
  assert.deepEqual(p.clicks, []);
  assert.deepEqual(p.reports, ["Select question 2 in the chat outline."]);
});
test("without an outline, scrolls only to a rendered message with the same ID", (t) => {
  const rows = '<p data-message-id="m6" data-top="100"></p><p data-message-id="m7" data-top="300"></p>';
  const p = page(t, pane("", rows).replace('role="tablist"', 'role="tablist" data-hidden'));
  p.jump({ ...target, messageId: "m8" });
  p.wait(500);
  const scroll = p.document.querySelector('[data-testid="agent-chat-scroll"]')!;
  assert.equal(scroll.scrollTop, 0);
  p.jump();
  p.wait(60);
  assert.equal(scroll.scrollTop, 292);
  assert.deepEqual(p.reports, ["Chat / Question 2"]);
});
test("a long chat opens the range that holds the question and picks its row", (t) => {
  const range = (i: number) => `<button role="tab" data-testid="chat-outline-range-tick-${i}"></button>`;
  const p = page(t, pane(range(0) + range(1)));
  const second = p.document.querySelector<HTMLElement>('[data-testid$="range-tick-1"]')!;
  second.addEventListener("focus", () =>
    p.document.body.insertAdjacentHTML(
      "beforeend",
      `<div role="listbox" data-testid="chat-outline-list-scroll" data-left="24">
        <div role="option" data-testid="chat-outline-list-row-7"></div></div>`,
    ),
  );
  p.jump({ ...target, position: 30, count: 40 });
  p.wait(60);
  assert.deepEqual(p.clicks, []);
  p.wait(100);
  assert.deepEqual(p.clicks, ["chat-outline-list-row-7"]);
});
test("a newer jump replaces the previous one, and a missing question is reported", (t) => {
  const p = page(t, pane(tick(7)));
  p.jump();
  startJump(
    chat,
    () => undefined,
    (text) => p.reports.push(text),
  );
  p.wait(3000);
  assert.deepEqual(p.clicks, []);
  assert.deepEqual(p.reports, ["Could not locate the starting question. Check the chat history and the link."]);
});
