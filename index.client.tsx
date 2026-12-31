import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Platform } from "react-native";
import { Details, Panel, Sidebar } from "./client/board";
import { detailParams, panelId } from "./client/details";
import { ChatMarker, cancelJump } from "./client/web";

export default function contribute(client: PluginClientContext) {
  const cleanups = [
    client.addSidebarView({
      id: "board",
      title: "Workboard",
      description: "Open chat history, experiments by topic and the shared HTML board.",
      Component: Sidebar,
    }),
    client.addWorkspacePanel({
      id: "board",
      title: "Workboard",
      icon: "PanelsTopLeft",
      locations: ["explorer", "workspace"],
      Component: Panel,
    }),
    client.addWorkspacePanel({
      id: panelId,
      title: "Workboard details",
      icon: "PanelsTopLeft",
      locations: ["workspace"],
      params: detailParams,
      Component: Details,
    }),
    client.addCommandCenterItem({
      id: "open-board",
      title: "Open Workboard",
      icon: "PanelsTopLeft",
      keywords: ["research", "board", "tasks", "experiments", "todo", "history"],
      context: "workspace",
      onSelect: ({ workspaceLayout }) => {
        workspaceLayout.open({ panelId: "board" }, { placement: { type: "explorer" } });
      },
    }),
    client.addCommandCenterItem({
      id: "toggle-board",
      title: "Toggle Workboard sidebar",
      icon: "PanelLeft",
      context: "global",
      onSelect: () => client.sidebarView.toggle("board"),
    }),
  ];
  if (Platform.OS === "web" && client.addChatFooterItem) {
    cleanups.push(client.addChatFooterItem({ id: "workboard-origin", Component: ChatMarker }));
  }
  return () => {
    cancelJump();
    for (const remove of cleanups.reverse()) void remove();
  };
}
