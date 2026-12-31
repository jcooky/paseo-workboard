import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Platform } from "react-native";
import { ChatMarker, cancelJump } from "./client/web";
import { Details, Panel, Sidebar } from "./client/board";
import { detailParams, panelId } from "./client/details";

export default function contribute(client: PluginClientContext) {
  const cleanups = [
    client.addSidebarView({
      id: "board",
      title: "Workboard",
      description: "자동 대화 기록, 주제별 실험과 자유 편집 보드를 엽니다.",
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
      title: "Workboard 상세",
      icon: "PanelsTopLeft",
      locations: ["workspace"],
      params: detailParams,
      Component: Details,
    }),
    client.addCommandCenterItem({
      id: "open-board",
      title: "Open Workboard",
      icon: "PanelsTopLeft",
      keywords: ["리서치", "보드", "할 일", "연구", "todo", "history"],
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
