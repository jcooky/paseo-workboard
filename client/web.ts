import { createElement, useCallback, useRef } from "react";
import { Platform, View } from "react-native";
import type { PluginChatFooterItemProps } from "@getpaseo/plugin/client";
import { rangeIndex, type Jump } from "../shared/outline";

// Paseo 0.22.3 has no public prompt-jump action. On web, use the visible control in
// the same chat as our footer. Keep the dependency on the web markup isolated here.
type Node = {
  closest(selector: string): Node | null;
  querySelectorAll(selector: string): ArrayLike<Node>;
  getAttribute(name: string): string | null;
  getBoundingClientRect(): { width: number; height: number; top: number; left: number; right: number };
  ownerDocument: { activeElement: Node | null; querySelectorAll(selector: string): ArrayLike<Node> };
  focus(options: { preventScroll: boolean }): void;
  scrollTop: number;
  click(): void;
};
type Chat = { hostId: string; id: string };
const markers = new Map<Node, Chat>();
const viewport = '[data-testid="agent-chat-scroll"]';
const surface = '[data-chat-rail-active="true"]';
const rail = '[data-testid="chat-outline-rail"][role="tablist"]';

export function ChatMarker({ host, agentId }: PluginChatFooterItemProps) {
  const previous = useRef<Node | null>(null);
  const ref = useCallback(
    (view: View | null) => {
      if (previous.current) markers.delete(previous.current);
      const node = view as unknown as Node | null;
      previous.current = node;
      if (node && typeof node.closest === "function") markers.set(node, { hostId: host.id, id: agentId });
    },
    [host.id, agentId],
  );
  if (Platform.OS !== "web") return null;
  return createElement(View, { ref, pointerEvents: "none", style: { height: 0, width: 0 } });
}

function visible(node: Node) {
  const box = node.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

function activeScroll(chat: Chat) {
  const scrolls = new Set<Node>();
  for (const [marker, ref] of markers) {
    if (ref.id !== chat.id || ref.hostId !== chat.hostId) continue;
    const scroll = marker.closest(viewport);
    if (scroll && visible(scroll)) scrolls.add(scroll);
  }
  return scrolls.size === 1 ? [...scrolls][0] : undefined;
}

type Picker = { focused?: Node; scrolled?: boolean };
function chooseGrouped(outline: Node, target: Jump, picker: Picker) {
  const ticks = outline.querySelectorAll('[role="tab"][data-testid^="chat-outline-range-tick-"]');
  const range = rangeIndex(target.position, target.count, ticks.length);
  if (range === undefined) return;
  const tick = ticks[range];
  const doc = outline.ownerDocument;
  const lists = doc.querySelectorAll('[data-testid="chat-outline-list-scroll"][role="listbox"]');
  if (!picker.focused) {
    if (lists.length || !visible(tick)) return;
    picker.focused = tick;
    tick.focus({ preventScroll: true });
    return;
  }
  // The list is portalled. Never use an existing list or one belonging to another pane.
  if (tick !== picker.focused || doc.activeElement !== tick || lists.length !== 1) return;
  const list = lists[0];
  const gap = list.getBoundingClientRect().left - outline.getBoundingClientRect().right;
  if (gap < 0 || gap > 16 || !visible(list)) return;
  const rows = list.querySelectorAll('[role="option"][data-testid="chat-outline-list-row-' + target.seq + '"]');
  if (rows.length === 1 && visible(rows[0])) {
    rows[0].click();
    return "outline";
  }
  // In very long threads the exact option may be outside the virtualized list window.
  const first = list.querySelectorAll('[role="option"][data-testid^="chat-outline-list-row-"]')[0];
  if (first && !picker.scrolled) {
    const height = first.getBoundingClientRect().height;
    if (height > 0) {
      list.scrollTop = Math.max(0, (target.position - 0.5) * height - list.getBoundingClientRect().height / 2);
      picker.scrolled = true;
    }
  }
}

function reveal(chat: Chat, target: Jump, picker: Picker) {
  const scroll = activeScroll(chat);
  if (!scroll) return;
  const pane = scroll.closest(surface);
  if (pane) {
    const outlines = Array.from(pane.querySelectorAll(rail)).filter((o) => o.closest(surface) === pane && visible(o));
    if (outlines.length === 1) {
      const buttons = outlines[0].querySelectorAll('[role="tab"][data-testid="chat-outline-tick-' + target.seq + '"]');
      if (buttons.length === 1 && visible(buttons[0])) {
        buttons[0].click();
        return "outline";
      }
      if (outlines[0].querySelectorAll('[data-testid^="chat-outline-range-tick-"]').length)
        return chooseGrouped(outlines[0], target, picker);
    }
  }
  // No usable outline (e.g. narrow pane). Only move an existing row
  // with the exact message ID. Do not guess a scroll offset or click a neighbouring tick.
  if (!target.messageId) return;
  const rows = Array.from(scroll.querySelectorAll("[data-message-id]")).filter(
    (n) => n.getAttribute("data-message-id") === target.messageId && n.closest(viewport) === scroll && visible(n),
  );
  if (rows.length !== 1) return;
  scroll.scrollTop += rows[0].getBoundingClientRect().top - scroll.getBoundingClientRect().top - 8;
  return "row";
}

let timer: ReturnType<typeof setTimeout> | undefined;
export function cancelJump() {
  if (Platform.OS !== "web") return;
  clearTimeout(timer);
  timer = undefined;
}

// A tab may be mounted after openAgent returns. Only the latest navigation can scroll.
export function requestJump(chat: Chat, locate: () => Jump | undefined, report: (text: string) => void) {
  if (Platform.OS !== "web") {
    report("This device supports opening the chat tab only.");
    return;
  }
  cancelJump();
  const deadline = Date.now() + 2200;
  const picker: Picker = {};
  function attempt() {
    const target = locate();
    if (target) {
      try {
        const via = reveal(chat, target, picker);
        if (via) {
          report((via === "outline" ? "Chat outline" : "Chat") + " / Question " + target.position);
          return;
        }
      } catch {
        report("Look for the starting question in the chat tab.");
        return;
      }
    }
    if (Date.now() < deadline) {
      timer = setTimeout(attempt, 100);
      return;
    }
    report(
      target
        ? "Select question " + target.position + " in the chat outline."
        : "Could not locate the starting question. Check the chat history and the link.",
    );
  }
  timer = setTimeout(attempt, 60);
}
