import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useAgent, useAgents, usePaseo, type AgentRef, type WorkspaceRef } from "@getpaseo/plugin/client";
import { statusLabels, type Action, type Question, type Result, type Run, type Progress } from "../shared/protocol";
import { experimentAgent, matches, previewText, readJournal, stages, turns, type Journal } from "../shared/journal";
import { errorText } from "../shared/error";
import { locateQuestion } from "../shared/outline";
import { cancelJump, requestJump } from "./web";
import { AgentName, when, ExperimentView } from "./experiment";
import { Button, Field, Label, grow, row, useTheme } from "./ui";
import { Page } from "./frame";
import { overview } from "../shared/summary";
import { activities, actionName, type Feed } from "../shared/activity";
import { ActivityLine } from "./activity";
type Api = (op: Action) => Promise<Result>;
type Change = (agent: string, payload: Partial<Feed>) => void;
function queue() {
  let count = 0;
  const waiters: (() => void)[] = [];
  return async function next<T>(work: () => Promise<T>) {
    if (count >= 3) await new Promise<void>((resolve) => waiters.push(resolve));
    count++;
    try {
      return await work();
    } finally {
      count--;
      waiters.shift()?.();
    }
  };
}
const Observer = memo(function Observer({
  agent,
  update,
  schedule,
}: {
  agent: AgentRef;
  update: Change;
  schedule: ReturnType<typeof queue>;
}) {
  const paseo = usePaseo();
  const liveAgent = useAgent(agent, (a) => ({
    status: a.status,
    attentionReason: a.attentionReason,
    title: a.title,
    provider: a.provider,
  }));
  useEffect(() => {
    update(agent.key, { live: liveAgent });
  }, [agent.key, liveAgent, update]);
  useEffect(() => {
    const timeline = paseo.agents.ref(agent).timeline;
    let active = true,
      busy = false,
      dirty = false,
      reset = 0;
    let old: Journal | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let subscription: ReturnType<typeof timeline.subscribe> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let connected = false;
    const post = (value: Partial<Feed>) => {
      if (active) update(agent.key, value);
    };
    const later = (clear = false) => {
      if (!active) return;
      if (clear) {
        old = undefined;
        reset++;
        post({ items: [], plan: undefined, loading: true, action: undefined, outcome: undefined });
      }
      dirty = true;
      if (!busy && !timer) timer = setTimeout(refresh, 1600);
    };
    async function refresh() {
      timer = undefined;
      if (!active || busy) return;
      const generation = reset;
      const live = () => active && generation === reset;
      dirty = false;
      busy = true;
      try {
        const data = await readJournal(
          (options) =>
            schedule(() => {
              if (!live()) throw Error("Read canceled");
              return timeline.refetch(options);
            }),
          old,
          live,
          (partial) => {
            if (live())
              post({
                items: turns(agent.key, partial.messages, partial.end?.epoch),
                plan: partial.plan,
                loading: true,
              });
          },
        );
        if (live()) {
          old = data;
          post({
            items: turns(agent.key, data.messages, data.end?.epoch),
            plan: data.plan,
            switching: false,
            loading: false,
            error: connected ? undefined : "Reconnecting to live updates",
          });
        }
      } catch (e) {
        if (live()) {
          post({ error: errorText(e), loading: false });
          old = undefined;
          if (!dirty) timer = setTimeout(refresh, 15000);
        }
      } finally {
        busy = false;
        if (dirty) later();
      }
    }
    function disconnected() {
      if (!active || retry) return;
      connected = false;
      subscription?.();
      subscription = undefined;
      post({ error: "Reconnecting to live updates" });
      if (!old && !busy && !timer) later();
      retry = setTimeout(() => {
        retry = undefined;
        connect();
      }, 10000);
    }
    function connect() {
      try {
        subscription = timeline.subscribe(({ event }) => {
          if (!active) return;
          if (event.type === "timeline" && event.item.type === "tool_call") {
            post({ action: event.item.status === "running" ? actionName(event.item.detail?.type) : undefined });
            return;
          }
          if (event.type === "turn_started" || (event.type === "timeline" && event.item.type === "user_message"))
            post({ action: undefined, outcome: undefined, switching: true });
          if (event.type === "turn_completed" || event.type === "turn_failed" || event.type === "turn_canceled")
            post({
              action: undefined,
              outcome:
                event.type === "turn_failed" ? "failed" : event.type === "turn_canceled" ? "canceled" : "completed",
            });
          if (event.type === "error") disconnected();
          else if (["replacement", "rewind", "subscription_restored"].includes(event.type)) later(true);
          else if (
            event.type.startsWith("turn_") ||
            (event.type === "timeline" && ["user_message", "assistant_message", "todo"].includes(event.item.type))
          )
            later();
        });
        void subscription.ready.then(() => {
          if (!active) return;
          connected = true;
          if (!old && !busy && !timer) void refresh();
          else later();
        }, disconnected);
      } catch {
        disconnected();
      }
    }
    connect();
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(retry);
      subscription?.();
    };
  }, [agent, paseo, update, schedule]);
  return null;
});
const snippet = (s: string) =>
  s
    .slice(0, 1400)
    .replace(/\[([^\]]{1,300})\]\([^)]+\)/g, "$1")
    .replace(/[*#`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
function Runs({ items, inspect, open }: { items: Run[]; inspect: (id: string) => void; open: (id: string) => void }) {
  const { colors: c } = useTheme();
  const groups = new Map<string, Run[]>();
  for (const r of items) {
    const list = groups.get(r.topic) ?? [];
    list.push(r);
    groups.set(r.topic, list);
  }
  return (
    <>
      {Array.from(groups, ([topic, group]) => (
        <View key={topic} style={{ gap: 6, paddingVertical: 6 }}>
          <Label strong>{topic}</Label>
          {group.map((r) => (
            <View key={r.id} style={{ ...row, padding: 10, borderRadius: 8, backgroundColor: c.surface1 }}>
              <Pressable accessibilityRole="button" onPress={() => open(r.id)} style={{ ...grow, gap: 4 }}>
                <View style={row}>
                  <Label
                    small
                    strong
                    style={{
                      color:
                        r.status === "failed" ? c.statusDanger : r.status === "completed" ? c.statusSuccess : c.accent,
                    }}
                  >
                    {stages[r.stage]} / {statusLabels[r.status]}
                  </Label>
                  <Label small muted style={{ ...grow, textAlign: "right" }}>
                    {when(r.at)}
                  </Label>
                </View>
                <Label strong>{r.title}</Label>
                <Label muted lines={3}>
                  {r.note}
                </Label>
                <Label small muted>
                  {r.source ? "Open chat" : "View experiment history"} ›
                </Label>
              </Pressable>
              {r.source && <Button icon="History" name={"Experiment history for " + r.title} action={() => inspect(r.id)} />}
            </View>
          ))}
        </View>
      ))}
    </>
  );
}
async function allRuns(call: Api, id?: string) {
  const records: Run[] = [];
  let before: number | undefined;
  for (;;) {
    const page = await call({ op: "experiments", id, before });
    records.push(...(page.runs ?? []));
    if (!page.more) return records;
    const last = records.at(-1)?.seq;
    if (!last || (before && last >= before)) throw Error("Could not locate the next page of experiments.");
    before = last;
  }
}

export type Tab = "log" | "runs" | "board" | "summary";
export function JournalView({
  reference,
  call,
  openAgent,
  runCursor,
  compact,
  progress = [],
  board,
  tab,
  run,
  inspect,
}: {
  run?: string;
  inspect: (id?: string) => void;
  tab: Tab;
  reference: WorkspaceRef;
  call: Api;
  openAgent?: (ref: AgentRef) => void;
  runCursor?: number;
  compact: boolean;
  progress?: Progress[];
  board: (onExperiment?: (id: string) => void) => React.ReactNode;
}) {
  const { colors: c } = useTheme();
  const agents = useAgents({
    where: (a) => a.workspace.key === reference.key && !a.background,
    orderBy: ["lastActivityAt", "desc"],
  });
  const [feeds, set] = useState<Record<string, Feed>>({});
  const [notice, notify] = useState("");
  const currentFeeds = useRef(feeds);
  useEffect(() => {
    currentFeeds.current = feeds;
  }, [feeds]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const activeKeys = new Set(agents.map((agent) => agent.key));
    set((old) =>
      Object.keys(old).every((key) => activeKeys.has(key))
        ? old
        : Object.fromEntries(Object.entries(old).filter(([key]) => activeKeys.has(key))),
    );
  }, [agents]);
  const update = useCallback<Change>(
    (key, patch) => set((s) => ({ ...s, [key]: { ...(s[key] ?? { items: [] }), ...patch } })),
    [],
  );
  const schedule = useMemo(queue, []);

  const [query, search] = useState("");
  const [stage, choose] = useState("");
  const [limit, more] = useState(40);
  const [mentions, toggleMentions] = useState(false);
  useEffect(() => {
    search("");
    choose("");
    more(40);
    toggleMentions(false);
  }, [tab]);
  const list = useQuery({
    queryKey: ["workboard-runs", reference.key, runCursor],
    queryFn: () => allRuns(call),
    enabled: runCursor !== undefined,
    placeholderData: (prev, query) => (query?.queryKey[1] === reference.key ? prev : undefined),
    gcTime: 0,
    retry: 1,
  });
  const detail = useQuery({
    queryKey: ["workboard-runs", reference.key, runCursor, run],
    queryFn: () => allRuns(call, run),
    enabled: !!run,
    placeholderData: (prev, query) => (query?.queryKey.at(-1) === run ? prev : undefined),
    gcTime: 0,
    retry: 1,
  });
  const entries = useMemo(
    () => agents.flatMap((a) => feeds[a.key]?.items ?? []).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    [agents, feeds],
  );
  const byKey = new Map(agents.map((a) => [a.key, a]));
  const q = query.trim().toLowerCase();
  const experiments = tab === "runs";
  const results = entries.filter(
    (t) => matches(t, q) && (!experiments || (stage ? t.stages.some((s) => s === stage) : t.stages.length)),
  );
  const runs = (list.data ?? []).filter(
    (r) => (!stage || stage === r.stage) && [r.topic, r.title, r.id, r.note].join(" ").toLowerCase().includes(q),
  );
  const pending = agents.some((a) => !feeds[a.key] || feeds[a.key].loading);
  const errors = agents.filter((a) => feeds[a.key]?.error);
  function openQuestion(agent: AgentRef, source?: Question) {
    cancelJump();
    notify("");
    openAgent?.(agent);
    if (!source || !openAgent) return;
    requestJump(
      agent,
      () => {
        const feed = currentFeeds.current[agent.key];
        if (feed && !feed.loading) return locateQuestion(agent.id, feed.items, source);
      },
      notify,
    );
  }
  function openExperiment(id: string) {
    const target = experimentAgent(id, list.data ?? [], agents);
    if (target && openAgent) openQuestion(target, list.data?.find((r) => r.id === id)?.source);
    else {
      cancelJump();
      notify("");
      inspect(id);
    }
  }
  const custom = tab === "board" ? board(run ? undefined : openExperiment) : null;
  const automatic = tab === "summary" || (tab === "board" && !custom);
  const currentPlan = entries[0] ? feeds[entries[0].agent]?.plan : undefined;
  const lines = activities(agents, feeds, progress, list.data ?? []);
  const summary = automatic
    ? overview(
        entries,
        currentPlan,
        list.data ?? [],
        pending || list.isLoading,
        !!errors.length || !!list.error,
        Boolean(lines[0]?.text),
        compact,
      )
    : "";
  const showTurns = !experiments || !!q || mentions;

  return (
    <>
      {agents.map((a) => (
        <Observer key={a.key} agent={a} update={update} schedule={schedule} />
      ))}
      {/* Keep the list or HtmlFrame mounted so Back preserves its search, scroll and local HTML state. */}
      <View style={{ flex: 1, minHeight: 0, display: run ? "none" : "flex" }}>
        {(tab === "board" || automatic) && <ActivityLine items={lines} />}
        {automatic ? (
          <Page
            key="automatic"
            detail={!compact}
            source={summary}
            data={[]}
            onExperiment={run ? undefined : openExperiment}
          />
        ) : tab === "board" ? (
          custom
        ) : (
          <ScrollView
            key={tab}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 8, padding: 12, paddingBottom: 28 }}
          >
            <Field
              placeholder={experiments ? "Search topics, runs and results" : "Search questions and answers"}
              value={query}
              onChangeText={(text) => {
                search(text);
                more(40);
              }}
            />
            {pending && (
              <Label small muted>
                Loading earlier chats…
              </Label>
            )}
            {errors.map((a) => (
              <Label key={a.key} small style={{ color: c.statusWarning }}>
                {feeds[a.key].error}
              </Label>
            ))}
            {experiments ? (
              <>
                <View style={{ ...row, flexWrap: "wrap", gap: 4 }}>
                  {Object.entries({ "": "All", ...stages }).map(([id, name]) => (
                    <Button
                      key={id}
                      text={name}
                      active={stage === id}
                      action={() => {
                        choose(id);
                        more(40);
                      }}
                    />
                  ))}
                </View>
                {list.error && <Label>{list.error.message}</Label>}
                {runs.length > 0 ? (
                  <Runs items={runs} inspect={inspect} open={openExperiment} />
                ) : (
                  <Label small muted>
                    {list.isPending ? "Loading experiment history…" : "No matching runs."}
                  </Label>
                )}
                {results.length > 0 && !q && (
                  <Button
                    icon={mentions ? "ChevronUp" : "ChevronDown"}
                    text={"Related chats (" + results.length + ")"}
                    action={() => toggleMentions(!mentions)}
                  />
                )}
                {showTurns && results.length > 0 && (
                  <Label muted small>
                    Keyword matches can include examples and plans.
                  </Label>
                )}
              </>
            ) : (
              <Label small muted>
                Chats ({agents.length}) / Questions ({results.length})
              </Label>
            )}
            {!experiments && !results.length && !pending && (
              <Label muted>
                {q ? "No matching chats." : "Your first question will appear here automatically."}
              </Label>
            )}
            {showTurns &&
              results.slice(0, limit).map((t) => {
                const agent = byKey.get(t.agent)!;
                const focus = q ? previewText(t, q) : "";
                return (
                  <Pressable
                    key={t.key}
                    accessibilityRole="button"
                    disabled={!openAgent}
                    onPress={() => openQuestion(agent, t.question && { agentId: agent.id, ...t.question })}
                    style={{ gap: 6, paddingVertical: 8, borderTopWidth: 1, borderColor: c.border }}
                  >
                    <View style={row}>
                      <AgentName agent={agent} />
                      <Label small muted>
                        {when(t.at)}
                      </Label>
                    </View>
                    <Label lines={2}>{snippet(t.prompt)}</Label>
                    {!!focus && (
                      <Label muted lines={2}>
                        {snippet(focus)}
                      </Label>
                    )}
                  </Pressable>
                );
              })}
            {showTurns && results.length > limit && (
              <Button text={"Show earlier results (" + (results.length - limit) + ")"} action={() => more(limit + 40)} />
            )}
          </ScrollView>
        )}
      </View>
      {run && (
        <ExperimentView
          key={run}
          id={run}
          records={detail.data}
          error={detail.error}
          reference={reference}
          agents={agents}
          feeds={feeds}
          entries={entries}
          openAgent={openAgent ? openQuestion : undefined}
          call={call}
          back={() => inspect(undefined)}
        />
      )}
      {!!notice && (
        <Pressable
          accessibilityRole="button"
          accessibilityLiveRegion="polite"
          onPress={() => notify("")}
          style={{ paddingHorizontal: 12, paddingVertical: 8, backgroundColor: c.surface1 }}
        >
          <Label small>{notice}</Label>
        </Pressable>
      )}
    </>
  );
}
