import assert from "node:assert/strict";
import test from "node:test";
import type { PluginWorkspaceLayout } from "@getpaseo/plugin/client";
import { detailParams, leaveDetails, showDetails } from "./details.ts";

function fixture({ mobile = false, detail = false, missing = false } = {}) {
  const actions: unknown[] = [];
  const tabs = [
    {
      id: "page",
      panelId: "paseo-workboard/details",
      params: { view: "board", from: "chat" },
      paneId: mobile ? null : "main",
    },
    ...(missing ? [] : [{ id: "chat", panelId: "paseo/agent", params: {}, paneId: "main" }]),
  ];
  const layout = {
    get: () => ({ focusedTabId: detail ? "page" : "chat", tabs }),
    open: (...args: unknown[]) => actions.push(args),
    focus: (id: string) => actions.push(["focus", id]),
    close: (id: string) => actions.push(["close", id]),
  } as unknown as PluginWorkspaceLayout;
  return { layout, actions };
}
test("launches reuse one workspace panel and keep the original tab on retarget", () => {
  for (const detail of [true, false]) {
    const { layout, actions } = fixture({ detail });
    showDetails(layout, "runs");
    assert.deepEqual(actions, [
      [
        { panelId: "details", params: { view: "runs", from: "chat" } },
        { intent: "reveal", placement: { type: "focused" } },
      ],
    ]);
  }
});
test("Back focuses the previous workspace tab, closes only its own overlay on mobile or if orphaned", () => {
  for (const flags of [{}, { missing: true }, { mobile: true }]) {
    const { layout, actions } = fixture(flags);
    leaveDetails(layout, "page", "chat");
    assert.deepEqual(actions, flags.missing || flags.mobile ? [["close", "page"]] : [["focus", "chat"]]);
  }
});
test("detail navigation admits no editor operation, HTML content or raw session parameters", () => {
  assert.equal(detailParams.safeParse({ view: "restore" }).success, false);
  assert.equal(detailParams.safeParse({}).success, false);
  assert.deepEqual(detailParams.parse({ view: "board", html: "private", agentId: "secret" }), { view: "board" });
});
