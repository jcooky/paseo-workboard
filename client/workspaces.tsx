import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useWorkspace, useWorkspaces, type WorkspaceRef } from "@getpaseo/plugin/client";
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
  const [term, setTerm] = useState("");
  const [limit, setLimit] = useState(30);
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
        <Field placeholder="Search workspaces and projects" value={term} onChangeText={setTerm} />
        {workspaces.slice(0, limit).map((ref) => (
          <WorkspaceRow key={ref.key} reference={ref} current={ref.key === current?.key} select={() => select(ref)} />
        ))}
        {workspaces.length > limit && <Button text="Show more" action={() => setLimit(limit + 30)} />}
        {!workspaces.length && <Label muted>No workspaces to show.</Label>}
      </ScrollView>
    </>
  );
}
