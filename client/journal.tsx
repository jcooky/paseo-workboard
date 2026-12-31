import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useAgents, type AgentRef, type WorkspaceRef } from "@getpaseo/plugin/client";
import { activities } from "../shared/activity";
import { experimentAgent } from "../shared/journal";
import { locateQuestion } from "../shared/outline";
import type { Progress, Question, Run } from "../shared/protocol";
import { overview } from "../shared/summary";
import { ActivityLine } from "./activity";
import type { Call } from "./api";
import { ExperimentView } from "./experiment";
import { loadingFeeds, useFeeds } from "./feeds";
import { Page } from "./frame";
import { ChatSearch, Experiments } from "./records";
import { Label, useTheme } from "./ui";
import { cancelJump, requestJump } from "./web";

async function allRuns(call: Call, id?: string) {
  const records: Run[] = [];
  let before: number | undefined;
  for (;;) {
    const page = await call({ op: "experiments", id, before });
    records.push(...page.runs);
    if (!page.more) return records;
    const last = records.at(-1)?.seq;
    if (!last || (before && last >= before)) throw Error("Could not locate the next page of experiments.");
    before = last;
  }
}

function useRuns(reference: WorkspaceRef, call: Call, cursor: number | undefined, id?: string) {
  return useQuery({
    queryKey: ["workboard-runs", reference.key, cursor, id],
    queryFn: () => allRuns(call, id),
    enabled: cursor !== undefined,
    // Keep the last list on screen while a new record loads, but never another board's or run's.
    placeholderData: (previous, query) =>
      query?.queryKey[1] === reference.key && query.queryKey[3] === id ? previous : undefined,
    gcTime: 0,
    retry: 1,
  });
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
  openRun,
}: {
  run?: string;
  openRun: (id?: string) => void;
  tab: Tab;
  reference: WorkspaceRef;
  call: Call;
  openAgent?: (ref: AgentRef) => void;
  runCursor?: number;
  compact: boolean;
  progress?: Progress[];
  /** The saved page, or null when the workspace has none. */
  board: (onExperiment?: (id: string) => void) => React.ReactNode;
}) {
  const { colors: c } = useTheme();
  const agents = useAgents({
    where: (a) => a.workspace.key === reference.key && !a.background,
    orderBy: ["lastActivityAt", "desc"],
  });
  const { feeds, observers } = useFeeds(agents);
  const entries = useMemo(
    () => agents.flatMap((a) => feeds[a.key]?.items ?? []).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    [agents, feeds],
  );
  const runs = useRuns(reference, call, runCursor);

  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  // The jump keeps looking after this render, so it needs the latest feeds.
  const latestFeeds = useRef(feeds);
  useEffect(() => {
    latestFeeds.current = feeds;
  }, [feeds]);

  function openQuestion(agent: AgentRef, source?: Question) {
    cancelJump();
    setNotice("");
    openAgent?.(agent);
    if (!source || !openAgent) return;
    requestJump(
      agent,
      () => {
        const feed = latestFeeds.current[agent.key];
        return feed && !feed.loading ? locateQuestion(agent.id, feed.items, source) : undefined;
      },
      setNotice,
    );
  }
  function openExperiment(id: string) {
    const agent = experimentAgent(id, runs.data ?? [], agents);
    if (agent && openAgent) return openQuestion(agent, runs.data?.find((r) => r.id === id)?.source);
    cancelJump();
    setNotice("");
    openRun(id);
  }

  const onExperiment = run ? undefined : openExperiment;
  const lines = activities(agents, feeds, progress, runs.data ?? []);
  function summary() {
    const source = overview(
      entries,
      entries[0] && feeds[entries[0].agent]?.plan,
      runs.data ?? [],
      loadingFeeds(agents, feeds) || runs.isLoading,
      agents.some((a) => feeds[a.key]?.error) || !!runs.error,
      Boolean(lines[0]?.text),
      compact,
    );
    return <Page key="automatic" detail={!compact} source={source} data={noData} onExperiment={onExperiment} />;
  }
  const records = { agents, feeds, entries, openQuestion: openAgent && openQuestion };
  function content() {
    switch (tab) {
      case "log":
        return <ChatSearch {...records} />;
      case "runs":
        return <Experiments {...records} runs={runs.data} error={runs.error} open={openExperiment} inspect={openRun} />;
      case "summary":
        return summary();
      case "board":
        return board(onExperiment) ?? summary();
    }
  }

  return (
    <>
      {observers}
      {/* Keep the list or HtmlFrame mounted so Back preserves its search, scroll and local HTML state. */}
      <View style={{ flex: 1, minHeight: 0, display: run ? "none" : "flex" }}>
        {(tab === "board" || tab === "summary") && <ActivityLine items={lines} />}
        {content()}
      </View>
      {run && (
        <ExperimentDetails
          key={run}
          id={run}
          runCursor={runCursor}
          reference={reference}
          agents={agents}
          feeds={feeds}
          entries={entries}
          openAgent={openAgent && openQuestion}
          call={call}
          back={() => openRun(undefined)}
        />
      )}
      {!!notice && (
        <Pressable
          accessibilityRole="button"
          accessibilityLiveRegion="polite"
          onPress={() => setNotice("")}
          style={{ paddingHorizontal: 12, paddingVertical: 8, backgroundColor: c.surface1 }}
        >
          <Label small>{notice}</Label>
        </Pressable>
      )}
    </>
  );
}

const noData: never[] = [];
function ExperimentDetails({
  runCursor,
  ...props
}: { runCursor?: number } & Omit<React.ComponentProps<typeof ExperimentView>, "records" | "error">) {
  const { data, error } = useRuns(props.reference, props.call, runCursor, props.id);
  return <ExperimentView {...props} records={data} error={error} />;
}
