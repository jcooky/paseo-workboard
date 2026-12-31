import { useState } from "react";
import { View } from "react-native";
import {
  useWorkspace,
  useWorkspaceLayout,
  type AgentRef,
  type PluginSidebarViewProps,
  type PluginWorkspacePanelProps,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { Label, ThemeContext } from "./ui";
import { Workspaces } from "./workspaces";
import { leaveDetails, showDetails, type DetailParams } from "./details";
import { Document } from "./document";

type Props = {
  reference: WorkspaceRef;
  openAgent?: (ref: AgentRef) => void;
  switchWorkspace?: (ref: WorkspaceRef) => void;
  dismiss?: () => void;
  detail?: { view: DetailParams["view"]; back: () => void };
};
function Board(props: Props) {
  const layout = useWorkspaceLayout(props.reference.id);
  const [switching, setSwitching] = useState(false);
  const title = useWorkspace(props.reference, (w) => w.title || w.name);
  const select = props.switchWorkspace;
  if (switching && select)
    return (
      <Workspaces
        current={props.reference}
        select={(ws) => {
          setSwitching(false);
          select(ws);
        }}
        back={() => setSwitching(false)}
      />
    );
  return (
    <Document
      reference={props.reference}
      title={title || "Workboard"}
      openAgent={props.openAgent}
      spaces={select ? () => setSwitching(true) : undefined}
      detail={props.detail}
      showDetails={(view) => {
        showDetails(layout, view);
        props.dismiss?.();
      }}
    />
  );
}

export function Sidebar({ theme, active, navigation, dismiss, layout }: PluginSidebarViewProps) {
  return (
    <ThemeContext.Provider value={theme}>
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        {active.workspace ? (
          <Board
            key={active.workspace.key}
            reference={active.workspace}
            dismiss={layout.compact ? dismiss : undefined}
            switchWorkspace={navigation.openWorkspace}
            openAgent={navigation.openAgent}
          />
        ) : (
          <Workspaces select={navigation.openWorkspace} />
        )}
      </View>
    </ThemeContext.Provider>
  );
}
export function Panel({ theme, workspaceId, navigation }: PluginWorkspacePanelProps) {
  const reference = useWorkspace(workspaceId, (w) => w.ref);
  return (
    <ThemeContext.Provider value={theme}>
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        {reference ? (
          <Board
            key={reference.key}
            reference={reference}
            openAgent={
              navigation ? (ref) => navigation.openAgent({ serverId: ref.hostId, agentId: ref.id }) : undefined
            }
          />
        ) : (
          <Label muted>Loading workspace…</Label>
        )}
      </View>
    </ThemeContext.Provider>
  );
}

export function Details({
  theme,
  workspaceId,
  navigation,
  tab,
  params,
  revision,
}: PluginWorkspacePanelProps<DetailParams>) {
  const reference = useWorkspace(workspaceId, (w) => w.ref);
  const layout = useWorkspaceLayout(workspaceId);
  return (
    <ThemeContext.Provider value={theme}>
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        {reference ? (
          <View style={{ flex: 1, width: "100%", maxWidth: 960, alignSelf: "center" }}>
            <Board
              key={reference.key + "/" + revision}
              reference={reference}
              detail={{ view: params.view, back: () => leaveDetails(layout, tab.id, params.from) }}
              openAgent={
                navigation ? (ref) => navigation.openAgent({ serverId: ref.hostId, agentId: ref.id }) : undefined
              }
            />
          </View>
        ) : (
          <Label muted style={{ padding: 16 }}>
            Loading workspace…
          </Label>
        )}
      </View>
    </ThemeContext.Provider>
  );
}
