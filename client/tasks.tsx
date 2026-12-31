import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAgent, usePaseo, type AgentRef } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { View } from "react-native";
import { latestPlan } from "../shared/board";
import { progress, type Ticket } from "../shared/progress";
import { Button, Label, grow, row, useTheme } from "./ui";

// The Progress 1.24.1 ReportedBar with the count and accessible label kept on the outer view.
export function ProgressBar({ tickets }: { tickets: Ticket[] }) {
  const { colors: c } = useTheme();
  const { percent, segments } = progress(tickets);
  const done = segments.filter((x) => x.status === "done").length;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Completion"
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={{ gap: 6, paddingBottom: 5 }}
    >
      <View style={row}>
        <Label small muted style={grow}>
          {done} / {segments.length} complete
        </Label>
        <Label strong style={{ fontVariant: ["tabular-nums"] }}>
          {percent}%
        </Label>
      </View>
      <View style={{ height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: c.surface2 }}>
        <View
          style={{
            width: `${percent}%`,
            height: "100%",
            backgroundColor: percent === 100 ? c.statusSuccess : c.accent,
          }}
        />
      </View>
    </View>
  );
}

export function Plan({ agent, choose }: { agent: AgentRef; choose: () => void }) {
  const { colors: c } = useTheme();
  const paseo = usePaseo();
  const cache = useQueryClient();
  const title = useAgent(agent, (a) => a.title ?? a.provider);
  const [retry, setRetry] = useState(0);
  const [offline, setOffline] = useState(false);
  const queryKey = ["paseo-workboard", "plan", agent.key];
  const query = useQuery({
    queryKey,
    retry: 1,
    staleTime: 15000,
    queryFn: async () => {
      const page = await paseo.agents.ref(agent).timeline.refetch({ direction: "tail", limit: 200 });
      if (page.error) throw new Error(page.error);
      return latestPlan(page.entries);
    },
  });
  useEffect(() => {
    let live = true;
    const key = ["paseo-workboard", "plan", agent.key];
    const refresh = () => void cache.invalidateQueries({ queryKey: key });
    const failure = () => {
      if (live) setOffline(true);
    };
    setOffline(false);
    try {
      const stop = paseo.agents.ref(agent).timeline.subscribe(({ event }) => {
        if (!live) return;
        if (event.type === "timeline" && event.item.type === "todo") {
          void cache.cancelQueries({ queryKey: key });
          cache.setQueryData(key, event.item.items);
        } else if (["subscription_restored", "replacement", "rewind"].includes(event.type)) refresh();
        else if (event.type === "error") failure();
      });
      void stop.ready.then(() => {
        if (live) refresh();
      }, failure);
      return () => {
        live = false;
        stop();
      };
    } catch {
      failure();
    }
    return () => {
      live = false;
    };
  }, [agent, paseo, cache, retry]);
  const tasks = query.data ?? [];
  return (
    <View style={{ gap: 5 }}>
      <View style={row}>
        <Button
          name="Choose a chat for the plan"
          icon="ChevronDown"
          text={title || "Choose chat"}
          action={choose}
          style={{ ...grow, justifyContent: "flex-start" }}
        />
        <Button
          name="Refresh plan"
          icon="RefreshCw"
          action={() => {
            if (offline) setRetry((n) => n + 1);
            void query.refetch();
          }}
        />
      </View>
      {(offline || query.isError) && (
        <Label small style={{ color: c.statusDanger }}>
          Could not update the plan. Try refreshing it.
        </Label>
      )}
      {tasks.length ? (
        <>
          <ProgressBar
            tickets={tasks.map((t, i) => ({
              id: String(i),
              status: t.completed ? "done" : t.status === "in_progress" ? "working" : "not_started",
            }))}
          />
          {tasks.map((t, i) => (
            <View key={i} style={{ ...row, alignItems: "flex-start" }}>
              <Icon
                name={t.completed ? "CircleCheck" : t.status === "in_progress" ? "Clock3" : "Circle"}
                size={14}
                color={t.completed ? c.statusSuccess : t.status === "in_progress" ? c.accent : c.foregroundMuted}
              />
              <Label small muted={t.completed} style={grow}>
                {t.text}
              </Label>
            </View>
          ))}
        </>
      ) : (
        !query.isError && (
          <Label small muted>
            {query.isPending ? "Loading plan…" : "No agent plan in recent activity."}
          </Label>
        )
      )}
    </View>
  );
}
