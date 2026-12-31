import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useAgent, useWorkspace, useWorkspaces, type AgentRef, type WorkspaceRef } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { Button, Field, grow, Label, row, Top, useTheme } from "./ui";

function WorkspaceRow({
  reference,
  select,
  current,
}: {
  reference: WorkspaceRef;
  select: () => void;
  current: boolean;
}) {
  const { colors: c } = useTheme();
  const ws = useWorkspace(reference, (w) => ({
    title: w.title || w.name,
    project: w.projectDisplayName,
    status: w.indicatorLabel,
  }));
  if (!ws) return null;
  return (
    <Pressable
      onPress={select}
      accessibilityRole="button"
      accessibilityLabel={ws.title}
      style={{ ...row, padding: 9, backgroundColor: current ? c.surface2 : undefined, borderRadius: 7 }}
    >
      <Icon name={current ? "FolderOpen" : "Folder"} color={c.foregroundMuted} size={16} />
      <View style={grow}>
        <Label lines={1} strong={current}>
          {ws.title}
        </Label>
        <Label lines={1} muted small>
          {[ws.project, ws.status].filter(Boolean).join(" / ") || reference.hostId}
        </Label>
      </View>
    </Pressable>
  );
}
export function Workspaces({
  current,
  select,
  back,
}: {
  current?: WorkspaceRef;
  select: (ref: WorkspaceRef) => void;
  back?: () => void;
}) {
  const [term, set] = useState("");
  const [limit, more] = useState(30);
  const workspaces = useWorkspaces({
    where: (w) =>
      !w.background &&
      [w.title, w.name, w.projectDisplayName, w.branch, w.hostId]
        .join(" ")
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
    orderBy: ["lastPromptAt", "desc"],
  });
  return (
    <>
      {back && <Top title="Switch workspace" back={back} />}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12, gap: 6 }}>
        <Field placeholder="Search workspaces and projects" value={term} onChangeText={set} />
        {workspaces.slice(0, limit).map((ref) => (
          <WorkspaceRow key={ref.key} reference={ref} current={ref.key === current?.key} select={() => select(ref)} />
        ))}
        {workspaces.length > limit && <Button text="Show more" action={() => more(limit + 30)} />}
        {!workspaces.length && <Label muted>No workspaces to show.</Label>}
      </ScrollView>
    </>
  );
}

function ChatRow({
  agent,
  selected,
  open,
  pin,
}: {
  agent: AgentRef;
  selected: boolean;
  open: () => void;
  pin?: (title: string) => void;
}) {
  const { colors: c } = useTheme();
  const chat = useAgent(agent, (a) => ({ title: a.title || a.provider, time: a.lastActivityAt, status: a.status }));
  if (!chat) return null;
  const time = new Date(chat.time);
  return (
    <View
      style={{
        ...row,
        gap: 1,
        backgroundColor: selected ? c.surface2 : undefined,
        borderRadius: 8,
        paddingHorizontal: 5,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={chat.title}
        onPress={open}
        style={{ ...row, ...grow, paddingVertical: 8 }}
      >
        <Icon name="MessageSquare" size={14} color={chat.status === "running" ? c.statusSuccess : c.foregroundMuted} />
        <Label lines={1} style={grow}>
          {chat.title}
        </Label>
        <Label small muted>
          {time.getMonth() + 1}/{time.getDate()}
        </Label>
      </Pressable>
      {pin && <Button icon="BookmarkPlus" name={"Save " + chat.title + " as a card"} action={() => pin(chat.title)} />}
    </View>
  );
}
export function Chats({
  agents,
  active,
  open,
  pin,
}: {
  agents: readonly AgentRef[];
  active?: AgentRef;
  open: (a: AgentRef) => void;
  pin?: (a: AgentRef, title: string) => void;
}) {
  const [limit, more] = useState(5);
  return (
    <>
      {agents.slice(0, limit).map((a) => (
        <ChatRow
          key={a.key}
          agent={a}
          selected={a.key === active?.key}
          open={() => open(a)}
          pin={pin ? (title) => pin(a, title) : undefined}
        />
      ))}
      {agents.length > limit && (
        <Button text={`Show earlier chats (${agents.length - limit})`} action={() => more(limit + 20)} />
      )}
      {!agents.length && (
        <Label muted small>
          No chats to show.
        </Label>
      )}
    </>
  );
}
