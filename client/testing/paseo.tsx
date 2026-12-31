// A small Paseo host. Chats are supplied by the test, and board requests go to a real store.

import type { PluginRpcContract } from "@getpaseo/plugin";
import type { AgentRef, WorkspaceRef } from "@getpaseo/plugin/client";
import { type ReactNode, useSyncExternalStore } from "react";
import type { input, output, ZodType } from "zod";
import { Store } from "../../server/state";
import type { Page } from "../../shared/journal";
import type { Action } from "../../shared/protocol";

type Listener = (message: { event: { type: string; item?: object } }) => void;
type Chat = { ref: AgentRef; title: string; prompt: string; reads: number; listeners: Set<Listener> };

export const workspace = { id: "ws", key: "host/ws", hostId: "host" } as WorkspaceRef;
export const host = {
  store: new Store(":memory:"),
  chats: [] as Chat[],
  copied: "",
  reset() {
    host.store.close();
    host.store = new Store(":memory:");
    host.chats = [];
    host.copied = "";
  },
  addChat(id: string, prompt: string) {
    const ref = { id, key: "host/" + id, hostId: "host" } as AgentRef;
    const chat: Chat = { ref, title: "Chat " + id, prompt, reads: 0, listeners: new Set() };
    host.chats = [...host.chats, chat];
    return chat;
  },
};

const chatOf = (ref: AgentRef) => host.chats.find((chat) => chat.ref.key === ref.key)!;
const timeline = (chat: Chat) => ({
  async refetch(): Promise<Page> {
    chat.reads++;
    const item = { type: "user_message", text: chat.prompt, messageId: "m1" };
    const entries = [{ seqStart: 1, seqEnd: 1, timestamp: "2026-01-01T00:00:00Z", item }];
    return { epoch: "e", entries, hasOlder: false, startCursor: null, endCursor: { epoch: "e", seq: 1 } };
  },
  subscribe(listener: Listener) {
    chat.listeners.add(listener);
    return Object.assign(() => void chat.listeners.delete(listener), { ready: Promise.resolve() });
  },
});
const paseo = { agents: { ref: (ref: AgentRef) => ({ timeline: timeline(chatOf(ref)) }) } };
export const usePaseo = () => paseo;

const refs = new WeakMap<Chat[], AgentRef[]>();
export function useAgents() {
  if (!refs.has(host.chats))
    refs.set(
      host.chats,
      host.chats.map((chat) => chat.ref),
    );
  return refs.get(host.chats)!;
}
const snapshots = new Map<string, unknown>();
export function useAgent<T>(ref: AgentRef, select: (agent: object) => T) {
  return useSyncExternalStore(
    () => () => {},
    () => {
      const value = select({ status: "idle", attentionReason: null, title: chatOf(ref).title, provider: "test" });
      const id = JSON.stringify([ref.key, value]);
      if (!snapshots.has(id)) snapshots.set(id, value);
      return snapshots.get(id) as T;
    },
  );
}

const handlers: Record<string, (input: never) => unknown> = {
  "workboard.run": ({ workspaceId, action }: { workspaceId: string; action: Exclude<Action, { op: "project" }> }) =>
    host.store.run(workspaceId, "user", action),
  "workboard.poll": ({ workspaceId, since }: { workspaceId: string; since?: number }) =>
    host.store.poll(workspaceId, since),
};
const calls = new Map<string, unknown>();
export function useRpc<I extends ZodType, O extends ZodType>(contract: PluginRpcContract<I, O>) {
  if (!calls.has(contract.name))
    calls.set(contract.name, async (value: input<I>) => {
      const request = contract.input.parse(JSON.parse(JSON.stringify(value)));
      return contract.output.parse(JSON.parse(JSON.stringify(handlers[contract.name](request as never))));
    });
  return calls.get(contract.name) as (value: input<I>) => Promise<output<O>>;
}

export const Icon = () => null;
export const copyText = async (text: string) => {
  host.copied = text;
};
export const HtmlFrame = ({ html }: { html: string }) => <iframe title="board" srcDoc={html} />;
export const Modal = Object.assign(({ open, children }: { open: boolean; children: ReactNode }) => open && children, {
  Content: ({ children }: { children: ReactNode }) => children,
});
