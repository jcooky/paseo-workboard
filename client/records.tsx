import type { AgentRef } from "@getpaseo/plugin/client";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { matches, previewText, stages, type Turn } from "../shared/journal";
import { type Question, type Run, statusLabels } from "../shared/protocol";
import { type Feeds, loadingFeeds } from "./feeds";
import { AgentName, Button, Field, grow, Label, row, useTheme, when } from "./ui";

const pageSize = 40;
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
              {r.source && (
                <Button icon="History" name={"Experiment history for " + r.title} action={() => inspect(r.id)} />
              )}
            </View>
          ))}
        </View>
      ))}
    </>
  );
}

type Props = {
  agents: readonly AgentRef[];
  feeds: Feeds;
  /** Questions from every chat, newest first. */
  entries: Turn[];
  openQuestion?: (agent: AgentRef, source?: Question) => void;
};

function Turns({
  agents,
  items,
  query,
  openQuestion,
}: Omit<Props, "feeds" | "entries"> & { items: Turn[]; query: string }) {
  const { colors: c } = useTheme();
  const [limit, setLimit] = useState(pageSize);
  const byKey = new Map(agents.map((a) => [a.key, a]));
  return (
    <>
      {items.slice(0, limit).map((turn) => {
        const agent = byKey.get(turn.agent);
        if (!agent) return null;
        const match = query ? previewText(turn, query) : "";
        return (
          <Pressable
            key={turn.key}
            accessibilityRole="button"
            disabled={!openQuestion}
            onPress={() => openQuestion?.(agent, turn.question && { agentId: agent.id, ...turn.question })}
            style={{ gap: 6, paddingVertical: 8, borderTopWidth: 1, borderColor: c.border }}
          >
            <View style={row}>
              <AgentName agent={agent} />
              <Label small muted>
                {when(turn.at)}
              </Label>
            </View>
            <Label lines={2}>{snippet(turn.prompt)}</Label>
            {!!match && (
              <Label muted lines={2}>
                {snippet(match)}
              </Label>
            )}
          </Pressable>
        );
      })}
      {items.length > limit && (
        <Button
          text={"Show earlier results (" + (items.length - limit) + ")"}
          action={() => setLimit(limit + pageSize)}
        />
      )}
    </>
  );
}

function Loading({ agents, feeds }: Pick<Props, "agents" | "feeds">) {
  const { colors: c } = useTheme();
  return (
    <>
      {loadingFeeds(agents, feeds) && (
        <Label small muted>
          Loading earlier chats…
        </Label>
      )}
      {agents.map(
        ({ key }) =>
          feeds[key]?.error && (
            <Label key={key} small style={{ color: c.statusWarning }}>
              {feeds[key].error}
            </Label>
          ),
      )}
    </>
  );
}

const list = { gap: 8, padding: 12, paddingBottom: 28 };

export function ChatSearch(props: Props) {
  const { agents, feeds, entries } = props;
  const [text, setText] = useState("");
  const query = text.trim().toLowerCase();
  const items = entries.filter((turn) => matches(turn, query));
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={list}>
      <Field placeholder="Search questions and answers" value={text} onChangeText={setText} />
      <Loading agents={agents} feeds={feeds} />
      <Label small muted>
        Chats ({agents.length}) / Questions ({items.length})
      </Label>
      {!items.length && !loadingFeeds(agents, feeds) && (
        <Label muted>{query ? "No matching chats." : "Your first question will appear here automatically."}</Label>
      )}
      <Turns key={query} {...props} items={items} query={query} />
    </ScrollView>
  );
}

export function Experiments({
  runs,
  error,
  open,
  inspect,
  ...props
}: Props & {
  runs?: Run[];
  error: Error | null;
  open: (id: string) => void;
  inspect: (id: string) => void;
}) {
  const { agents, feeds, entries } = props;
  const [text, setText] = useState("");
  const [stage, setStage] = useState<Run["stage"]>();
  const [showChats, setShowChats] = useState(false);
  const query = text.trim().toLowerCase();
  const found = (runs ?? []).filter(
    (r) => (!stage || stage === r.stage) && [r.topic, r.title, r.id, r.note].join(" ").toLowerCase().includes(query),
  );
  const chats = entries.filter(
    (turn) => matches(turn, query) && (stage ? turn.stages.includes(stage) : turn.stages.length > 0),
  );
  const listChats = chats.length > 0 && (showChats || !!query);
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={list}>
      <Field placeholder="Search topics, runs and results" value={text} onChangeText={setText} />
      <Loading agents={agents} feeds={feeds} />
      <View style={{ ...row, flexWrap: "wrap", gap: 4 }}>
        <Button text="All" active={!stage} action={() => setStage(undefined)} />
        {(Object.keys(stages) as Run["stage"][]).map((id) => (
          <Button key={id} text={stages[id]} active={stage === id} action={() => setStage(id)} />
        ))}
      </View>
      {error && <Label>{error.message}</Label>}
      {found.length > 0 ? (
        <Runs items={found} inspect={inspect} open={open} />
      ) : (
        <Label small muted>
          {runs || error ? "No matching runs." : "Loading experiment history…"}
        </Label>
      )}
      {chats.length > 0 && !query && (
        <Button
          icon={showChats ? "ChevronUp" : "ChevronDown"}
          text={"Related chats (" + chats.length + ")"}
          action={() => setShowChats(!showChats)}
        />
      )}
      {listChats && (
        <>
          <Label muted small>
            Keyword matches can include examples and plans.
          </Label>
          <Turns key={query + "/" + stage} {...props} items={chats} query={query} />
        </>
      )}
    </ScrollView>
  );
}
