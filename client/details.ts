import type { PluginWorkspaceLayout } from "@getpaseo/plugin/client";
import { z } from "zod";

// One tab per workspace. A launch hint can only choose a built-in destination.
export const detailParams = z.object({
  view: z.enum(["board", "runs", "log", "history"]),
  from: z.string().optional(),
});
export type DetailParams = z.infer<typeof detailParams>;
export type Destination = DetailParams["view"];
export const panelId = "details";
export function showDetails(layout: PluginWorkspaceLayout, view: Destination) {
  const { tabs, focusedTabId } = layout.get();
  const current = tabs.find((t) => t.id === focusedTabId);
  const from = current?.panelId === "paseo-workboard/" + panelId ? current.params.from : current?.id;
  layout.open(
    { panelId, params: { view, ...(typeof from === "string" && from ? { from } : {}) } },
    { intent: "reveal", placement: { type: "focused" } },
  );
}

export function leaveDetails(layout: PluginWorkspaceLayout, self: string, from?: string) {
  const { tabs } = layout.get();
  const page = tabs.find((t) => t.id === self);
  // Phone overlays must be dismissed to reveal the underlying workspace.
  if (page?.paneId && from && from !== self && tabs.some((t) => t.id === from)) layout.focus(from);
  else layout.close(self);
}
