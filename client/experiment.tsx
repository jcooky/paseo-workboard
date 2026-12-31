import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAgent, type AgentRef, type WorkspaceRef } from "@getpaseo/plugin/client";
import type { Action, Question, Result, Run } from "../shared/protocol";
import { questionIndex, stages, type Turn } from "../shared/journal";
import { Button, Field, Label, Top, grow, row, useTheme } from "./ui";

export function AgentName({ agent }: { agent: AgentRef }) {
  const name = useAgent(agent, (a) => a.title || a.provider);
  return (
    <Label small muted lines={1} style={grow}>
      {name || "Chat"}
    </Label>
  );
}
export const when = (at: string) =>
  new Date(at).toLocaleString("en-US", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
export const status = {
  planned: "Planned",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  canceled: "Canceled",
};

type Props = {
  id: string;
  records?: Run[];
  error: Error | null;
  reference: WorkspaceRef;
  agents: readonly AgentRef[];
  feeds: Record<string, { items: Turn[]; loading?: boolean; error?: string }>;
  entries: Turn[];
  openAgent?: (ref: AgentRef, source?: Question) => void;
  call: (op: Action) => Promise<Result>;
  back: () => void;
};

function RunHistory({ records }: { records: Run[] }) {
  const { colors: c } = useTheme();
  return (
    <>
      <Label muted small>
        {records[0].id} / Revisions ({records.length})
      </Label>
      {records.map((r) => (
        <View key={r.seq} style={{ paddingVertical: 10, borderTopWidth: 1, borderColor: c.border, gap: 6 }}>
          <Label strong>
            {r.topic} / {r.title}
          </Label>
          <Label small>
            {stages[r.stage]} / {status[r.status]} / {when(r.at)}
          </Label>
          <Label>{r.note}</Label>
          <Label muted small>
            {r.author}
          </Label>
        </View>
      ))}
    </>
  );
}

export function ExperimentView({
  id,
  records,
  error,
  reference,
  agents,
  feeds,
  entries,
  openAgent,
  call,
  back,
}: Props) {
  const { colors: c } = useTheme();
  const cache = useQueryClient();
  const [base, pick] = useState<number>();
  const [query, search] = useState("");
  const [limit, more] = useState(25);
  const link = useMutation({
    mutationFn: async (source: Question) => {
      if (base === undefined) return;
      const result = await call({ op: "link", id, source, base });
      await cache.invalidateQueries({ queryKey: ["workboard-runs", reference.key] });
      if (result.conflict) throw Error(result.conflict);
      pick(undefined);
    },
  });
  const run = records?.[0];
  const source = run?.source;
  const agent = agents.find((a) => a.id === source?.agentId);
  const feed = agent && feeds[agent.key];
  const start = source && agent && feed ? questionIndex(agent.id, feed.items, source) : -1;
  const q = query.trim().toLowerCase();
  const candidates = base === undefined ? [] : entries.filter((t) => t.question && t.prompt.toLowerCase().includes(q));
  const picking = base !== undefined;
  const goBack = () => {
    if (base !== undefined) {
      pick(undefined);
      link.reset();
    } else back();
  };
  return (
    <>
      <Top title={picking ? "Choose the starting question" : "Experiment history"} back={goBack} backLabel="Back" />
      <ScrollView
        key={picking ? "picker" : "records"}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 12, padding: 14, paddingBottom: 28 }}
      >
        {error && <Label>{error.message}</Label>}
        {!error && !run && (
          <Label muted>{records ? "Experiment not found in this workspace." : "Loading experiment…"}</Label>
        )}
        {run &&
          records &&
          (picking ? (
            <>
              <Field
                placeholder="Search questions"
                value={query}
                onChangeText={(s) => {
                  search(s);
                  more(25);
                }}
              />
              <Label small muted>
                Choose the question that started this experiment.
              </Label>
              {link.error && <Label style={{ color: c.statusWarning }}>{link.error.message}</Label>}
              {!candidates.length && (
                <Label muted>
                  {agents.some((a) => !feeds[a.key] || feeds[a.key]?.loading)
                    ? "Loading questions…"
                    : "No matching questions."}
                </Label>
              )}
              {candidates.slice(0, limit).map((t) => {
                const a = agents.find((a) => a.key === t.agent)!;
                return (
                  <Pressable
                    key={t.key}
                    accessibilityRole="button"
                    disabled={link.isPending}
                    style={{ gap: 4, borderTopWidth: 1, borderColor: c.border, paddingVertical: 8 }}
                    onPress={() => link.mutate({ agentId: a.id, ...t.question! })}
                  >
                    <View style={row}>
                      <AgentName agent={a} />
                      <Label muted small>
                        {when(t.at)}
                      </Label>
                    </View>
                    <Label lines={3}>{t.prompt}</Label>
                  </Pressable>
                );
              })}
              {candidates.length > limit && <Button text="Show earlier questions" action={() => more(limit + 25)} />}
            </>
          ) : (
            <>
              {agent && (
                <View style={row}>
                  <AgentName agent={agent} />
                  {openAgent && (
                    <Button text="Open chat" icon="ExternalLink" action={() => openAgent(agent, source)} />
                  )}
                </View>
              )}
              <Label muted small>
                {!source
                  ? "No starting question linked yet."
                  : !agent
                    ? "The linked chat is unavailable in this workspace."
                    : feed && start >= 0
                      ? "Starting question / " + when(feed.items[start].at)
                      : !feed || feed.loading
                        ? "Locating the starting question…"
                        : feed.error || "Could not find the starting question in this chat."}
              </Label>
              <Button
                text={source ? "Change question" : "Link question"}
                action={() => {
                  search("");
                  more(25);
                  pick(run.linkVersion ?? 0);
                }}
              />
              <RunHistory records={records} />
            </>
          ))}
      </ScrollView>
    </>
  );
}
