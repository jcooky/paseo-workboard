import { createElement, useCallback, useRef } from "react";
import { Platform, View } from "react-native";
import type { PluginChatFooterItemProps } from "@getpaseo/plugin/client";
import type { Jump } from "../shared/outline";
import { cancelJump, markers, startJump, type Chat, type Node } from "./jump";

export { cancelJump };

/** An empty footer item that marks which chat an element of the page belongs to. */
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

export function requestJump(chat: Chat, locate: () => Jump | undefined, report: (text: string) => void) {
  if (Platform.OS === "web") startJump(chat, locate, report);
  else report("This device supports opening the chat tab only.");
}
