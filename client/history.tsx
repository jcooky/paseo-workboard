import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useAgent, useWorkspace, useWorkspaces, type AgentRef, type WorkspaceRef } from "@getpaseo/plugin/client";
import { AgentChat, Icon } from "@getpaseo/plugin/client/ui";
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
      {back && <Top title="작업공간 전환" back={back} />}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12, gap: 6 }}>
        <Field placeholder="작업공간, 프로젝트 검색" value={term} onChangeText={set} />
        {workspaces.slice(0, limit).map((ref) => (
          <WorkspaceRow key={ref.key} reference={ref} current={ref.key === current?.key} select={() => select(ref)} />
        ))}
        {workspaces.length > limit && <Button text="더 보기" action={() => more(limit + 30)} />}
        {!workspaces.length && <Label muted>표시할 작업공간이 없습니다.</Label>}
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
      {pin && <Button icon="BookmarkPlus" name={chat.title + " 카드로 저장"} action={() => pin(chat.title)} />}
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
        <Button text={`이전 대화 ${agents.length - limit}개 더 보기`} action={() => more(limit + 20)} />
      )}
      {!agents.length && (
        <Label muted small>
          표시할 대화가 없습니다.
        </Label>
      )}
    </>
  );
}

export function Conversation({
  reference,
  back,
  open,
  pin,
}: {
  reference: AgentRef;
  back: () => void;
  open?: () => void;
  pin?: (title: string) => void;
}) {
  const title = useAgent(reference, (a) => a.title || a.provider) ?? "이전 대화";
  return (
    <>
      <Top title={title} back={back}>
        {pin && <Button icon="BookmarkPlus" name="카드로 저장" action={() => pin(title)} />}
        {open && <Button icon="ArrowUpRight" name="대화 탭 열기" action={open} />}
      </Top>
      {typeof AgentChat === "function" ? (
        <AgentChat agentId={reference.id} hostId={reference.hostId} composer={false} />
      ) : (
        <Label muted>대화 탭에서 이력을 확인하세요.</Label>
      )}
    </>
  );
}
