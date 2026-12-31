import assert from "node:assert/strict";
import test from "node:test";
import type { AgentRef } from "@getpaseo/plugin/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { JSDOM } from "jsdom";
import { act } from "react";
import type { Destination } from "./details";
import { Document } from "./document";
import { host, workspace } from "./testing/paseo";
import { ThemeContext } from "./ui";

const { window } = new JSDOM("<!doctype html><div id=root></div>");
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
// React DOM checks for a window when it loads.
const { createRoot } = await import("react-dom/client");
const colors = new Proxy({}, { get: () => "#000" });
const html = '<main id="page"><p id="a">one</p><p id="b">two</p></main>';

type Options = { showDetails?: (view: Destination) => void; detail?: { view: Destination; back: () => void } };
async function render(t: test.TestContext, { showDetails = () => {}, detail }: Options = {}) {
  const queries = new QueryClient();
  const root = createRoot(window.document.getElementById("root")!);
  const opened: AgentRef[] = [];
  const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)));
  t.after(async () => {
    await act(async () => root.unmount());
    queries.clear();
    host.reset();
  });
  await act(async () =>
    root.render(
      <QueryClientProvider client={queries}>
        <ThemeContext.Provider value={{ colors } as never}>
          <Document
            reference={workspace}
            title="Demo"
            detail={detail}
            showDetails={showDetails}
            openAgent={(ref) => opened.push(ref)}
          />
        </ThemeContext.Provider>
      </QueryClientProvider>,
    ),
  );
  await settle();
  const shown = <T extends Element>(selector: string) =>
    [...window.document.querySelectorAll<T & HTMLElement>(selector)].filter(
      (el) => !el.closest('[style*="display: none"]'),
    );
  const named = (selector: string, name: string) => {
    const matches = shown<HTMLElement>(selector).filter(
      (el) => (el.ariaLabel ?? el.getAttribute("aria-label")) === name,
    );
    assert.equal(matches.length, 1, `${matches.length} visible elements are named "${name}"`);
    return matches[0];
  };
  return {
    opened,
    settle,
    frame: () => window.document.querySelector("iframe"),
    text: () =>
      shown("span")
        .map((el) => el.textContent)
        .join("\n"),
    async press(name: string) {
      await act(async () => named("button", name).click());
      await settle();
    },
    async type(name: string, value: string) {
      const field = named("textarea", name);
      const { set } = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!;
      await act(async () => {
        set!.call(field, value);
        field.dispatchEvent(new window.Event("input", { bubbles: true }));
      });
    },
  };
}
const save = (author: string, base: number, content: string) =>
  host.store.edit("ws", author, { op: "write", base, reason: "test", html: content });

test("opening the menu, project files or an editor keeps chats connected and the page loaded", async (t) => {
  save("agent", 0, html);
  const chat = host.addChat("a", "Compare baselines");
  const app = await render(t);
  const frame = app.frame();
  const [listener] = chat.listeners;
  assert(frame);
  assert.equal(chat.reads, 1);
  for (const screen of ["Edit HTML", "Editable regions", "Project files"]) {
    await app.press("Manage board");
    await app.press(screen);
    await app.press("Back to board");
  }
  assert.equal(chat.reads, 1);
  assert.deepEqual([...chat.listeners], [listener]);
  assert.equal(app.frame(), frame);
});
test("a saved edit becomes the new page", async (t) => {
  save("agent", 0, html);
  const app = await render(t);
  await app.press("Manage board");
  await app.press("Editable regions");
  await app.press("Edit #a");
  await app.type("HTML", "changed");
  await app.press("Save");
  assert.equal(host.store.read("ws").html, html.replace("one", "changed"));
  assert(app.frame()?.srcdoc.includes("changed"));
});
test("the design kit loads before the page, so the page can override it", async (t) => {
  save("agent", 0, html);
  const source = (await render(t)).frame()!.srcdoc;
  assert(source.includes("@layer workboard{"));
  assert(source.indexOf("@layer workboard{") < source.indexOf(html));
});
test("a conflicting edit is kept as a draft and can continue from the latest page", async (t) => {
  save("agent", 0, html);
  const app = await render(t);
  await app.press("Manage board");
  await app.press("Edit HTML");
  save("agent", 1, "<p>newer</p>");
  await app.type("HTML", "<p>mine</p>");
  await app.press("Save");
  assert.match(app.text(), /stale/);
  assert.equal(host.store.history("ws").drafts.length, 1);
  assert.equal(host.store.read("ws").html, "<p>newer</p>");
  await app.press("Keep draft and open latest");
  await app.type("HTML", "<p>newer and mine</p>");
  await app.press("Save");
  assert.equal(host.store.read("ws").html, "<p>newer and mine</p>");
});
test("a batch draft lists each region instead of its stored JSON", async (t) => {
  save("agent", 0, html);
  save("agent", 1, html.replace("one", "newer"));
  const changes = [
    { target: "a", html: "mine" },
    { target: "b", html: "also mine" },
  ];
  host.store.edit("ws", "other", { op: "patch_many", base: 1, reason: "sync", changes });
  const app = await render(t, { detail: { view: "history", back: () => {} } });
  const draft = [...window.document.querySelectorAll("button")].find((b) => /Conflict draft/.test(b.textContent!))!;
  await act(async () => draft.click());
  await app.settle();
  const lines = app.text().split("\n");
  assert(lines.includes("mine") && lines.includes("also mine"));
  assert.doesNotMatch(app.text(), /\[\{"target"/);
});
test("the sidebar sends a view to the details tab, or shows it in place when tabs are unavailable", async (t) => {
  const visited: string[] = [];
  let tabs = true;
  const app = await render(t, {
    showDetails(view) {
      if (!tabs) throw Error("No layout");
      visited.push(view);
    },
  });
  await app.press("Search chats");
  assert.deepEqual(visited, ["log"]);
  assert.doesNotMatch(app.text(), /Chat history/);
  tabs = false;
  await app.press("Search chats");
  assert.match(app.text(), /Chat history/);
  await app.press("Back to the previous view");
  assert.doesNotMatch(app.text(), /Chat history/);
  await app.press("Manage board");
});
test("a details tab opened at revision history returns to its origin without reading chats", async (t) => {
  save("agent", 0, html);
  const chat = host.addChat("a", "Compare baselines");
  let returned = 0;
  const app = await render(t, { detail: { view: "history", back: () => returned++ } });
  assert.match(app.text(), /Revision history/);
  assert.equal(chat.reads, 0);
  await app.press("Back to board");
  assert.equal(returned, 1);
});
test("chat search filters questions and opens the chat that asked one", async (t) => {
  host.addChat("a", "Compare baselines");
  const chat = host.addChat("b", "Train the model");
  const app = await render(t, { detail: { view: "log", back: () => {} } });
  assert.match(app.text(), /Questions \(2\)/);
  await app.type("Search questions and answers", "TRAIN");
  await app.settle();
  assert.match(app.text(), /Questions \(1\)/);
  assert.doesNotMatch(app.text(), /Compare baselines/);
  const result = [...window.document.querySelectorAll("button")].find((b) => /Train the model/.test(b.textContent!))!;
  await act(async () => result.click());
  assert.deepEqual(app.opened, [chat.ref]);
});
test("experiments filter by stage, and an unlinked run opens its history", async (t) => {
  const run = { op: "experiment", base: 0, topic: "Baseline", status: "running", note: "Started" } as const;
  host.store.experiment("ws", "a", { ...run, id: "train-1", title: "First training", stage: "train" });
  host.store.experiment("ws", "a", { ...run, id: "test-1", title: "First evaluation", stage: "test" });
  const app = await render(t, { detail: { view: "runs", back: () => {} } });
  assert.match(app.text(), /Training \/ Running/);
  await app.press("Testing");
  assert.doesNotMatch(app.text(), /First training/);
  const row = [...window.document.querySelectorAll("button")].find((b) => /First evaluation/.test(b.textContent!))!;
  await act(async () => row.click());
  await app.settle();
  assert.match(app.text(), /Experiment history/);
  assert.match(app.text(), /No starting question linked yet/);
});
