import { type AgentRef, useAgent, usePaseo } from "@getpaseo/plugin/client";
import { memo, useCallback, useEffect, useState } from "react";
import type { Feed } from "../shared/activity";
import { followFeed, limiter } from "./feed";

export type Feeds = Record<string, Feed>;
export const loadingFeeds = (agents: readonly AgentRef[], feeds: Feeds) =>
  agents.some(({ key }) => !feeds[key] || feeds[key].loading);

type Update = (agentKey: string, patch: Partial<Feed>) => void;
type Limit = ReturnType<typeof limiter>;

const Observer = memo(function Observer({ agent, update, limit }: { agent: AgentRef; update: Update; limit: Limit }) {
  const paseo = usePaseo();
  const live = useAgent(agent, (a) => ({
    status: a.status,
    attentionReason: a.attentionReason,
    title: a.title,
    provider: a.provider,
  }));
  useEffect(() => update(agent.key, { live }), [agent.key, live, update]);
  useEffect(
    () => followFeed(agent.key, paseo.agents.ref(agent).timeline, limit, (patch) => update(agent.key, patch)),
    [agent, paseo, update, limit],
  );
  return null;
});

/** Follows every listed chat while `observers` is mounted. */
export function useFeeds(agents: readonly AgentRef[]) {
  const [feeds, setFeeds] = useState<Feeds>({});
  const [limit] = useState(() => limiter(3));
  useEffect(() => {
    const listed = new Set(agents.map((agent) => agent.key));
    setFeeds((old) =>
      Object.keys(old).every((key) => listed.has(key))
        ? old
        : Object.fromEntries(Object.entries(old).filter(([key]) => listed.has(key))),
    );
  }, [agents]);
  const update = useCallback<Update>(
    (key, patch) => setFeeds((old) => ({ ...old, [key]: { ...(old[key] ?? { items: [] }), ...patch } })),
    [],
  );
  const observers = agents.map((agent) => <Observer key={agent.key} agent={agent} update={update} limit={limit} />);
  return { feeds, observers };
}
