import type { AgentRef, WorkspaceRef } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { errorText } from "../shared/error";
import { useBoard, useCall } from "./api";
import type { Destination } from "./details";
import { type Edit, Editor } from "./editor";
import { Page } from "./frame";
import { JournalView, type Tab } from "./journal";
import { Menu } from "./menu";
import { ProjectFiles } from "./project";
import { Regions } from "./regions";
import { Revisions } from "./revisions";
import { Button, grow, Hint, Label, row, Top, useTheme } from "./ui";

const starter =
  '<main id="board" class="wb">\n  <section id="current">\n    <h1>Workboard</h1>\n    <p>Customize this page for your task.</p>\n  </section>\n</main>';
const tabTitles = { runs: "Experiments", log: "Chat history", summary: "Automatic summary" };

/** A screen that covers the current tab until it is closed. */
type Overlay = { view: "menu" | "regions" | "history" | "project" } | ({ view: "edit" } & Edit);

function BoardHeader({
  title,
  spaces,
  visit,
  manage,
}: {
  title: string;
  spaces?: () => void;
  visit: (view: Destination) => void;
  manage: () => void;
}) {
  const { colors: c } = useTheme();
  return (
    <View
      style={{
        ...row,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderBottomWidth: 1,
        borderColor: c.border,
        gap: 4,
      }}
    >
      <Pressable
        style={{ ...row, ...grow, minHeight: 32 }}
        onPress={spaces}
        disabled={!spaces}
        accessibilityRole={spaces ? "button" : "header"}
        accessibilityLabel={spaces ? "Switch workspace" : title}
      >
        <Label lines={1} strong style={{ flexShrink: 1 }}>
          {title}
        </Label>
        {spaces && <Icon name="ChevronsUpDown" color={c.foregroundMuted} size={13} />}
      </Pressable>
      <Button icon="Maximize2" text="Details" name="View board details" action={() => visit("board")} />
      <Button icon="Search" name="Search chats" action={() => visit("log")} />
      <Button icon="FlaskConical" name="Experiments" action={() => visit("runs")} />
      <Button icon="Ellipsis" name="Manage board" action={manage} />
    </View>
  );
}

export function Document({
  reference,
  title,
  spaces,
  detail,
  showDetails,
  openAgent,
}: {
  reference: WorkspaceRef;
  title: string;
  spaces?: () => void;
  /** Set in the details tab, which opens at `view` and closes with `back`. */
  detail?: { view: Destination; back: () => void };
  showDetails: (view: Destination) => void;
  openAgent?: (ref: AgentRef) => void;
}) {
  const [run, setRun] = useState<string>();
  const [tab, setTab] = useState<Tab>(detail && detail.view !== "history" ? detail.view : "board");
  const [overlay, setOverlay] = useState<Overlay | undefined>(
    detail?.view === "history" ? { view: "history" } : undefined,
  );
  // The destination shown in the sidebar itself when the details tab could not be opened.
  const [inline, setInline] = useState<Destination>();
  const entry = detail?.view ?? inline;
  const wide = !!entry;

  const call = useCall(reference.id);
  const { state, page, head, live, refresh } = useBoard(reference, call, !overlay);

  function show(view: Tab | "history") {
    setTab(view === "history" ? "board" : view);
    setOverlay(view === "history" ? { view } : undefined);
  }
  function visit(view: Destination) {
    if (!wide) {
      try {
        showDetails(view);
        setOverlay(undefined);
        return;
      } catch {
        // This client's layout may not include the workspace. Show the view here instead.
        setInline(view);
      }
    }
    show(view);
  }
  function leave() {
    if (detail) return detail.back();
    setInline(undefined);
    show("board");
  }
  // A details tab opened at one view returns to where it came from, not to the board.
  const up = () => (entry && entry !== "board" ? leave() : show("board"));
  function close() {
    setOverlay(undefined);
    void refresh();
  }
  const edit = (target: string, html: string, base: number) => setOverlay({ view: "edit", target, html, base });

  function cover(current: Overlay) {
    switch (current.view) {
      case "menu":
        return (
          <Menu
            head={head}
            ready={!state.isPending && !state.error && (!head || !!page.data)}
            back={close}
            edit={() => edit("", page.data?.html ?? starter, head)}
            regions={() => setOverlay({ view: "regions" })}
            history={() => visit("history")}
            project={() => setOverlay({ view: "project" })}
            summary={() => show("summary")}
          />
        );
      case "regions":
        return <Regions page={page.data} call={call} back={close} edit={edit} />;
      case "history":
        return <Revisions boardKey={reference.key} call={call} head={head} refresh={refresh} back={up} />;
      case "project":
        return <ProjectFiles boardKey={reference.key} call={call} refresh={refresh} back={close} />;
      case "edit":
        return (
          <Editor
            key={current.target + "#" + current.base}
            edit={current}
            latest={page.data}
            live={live}
            call={call}
            back={close}
            refresh={refresh}
            restart={(latest) => edit("", latest.html, latest.version)}
          />
        );
    }
  }

  const error = state.error || page.error;
  return (
    <>
      {overlay && cover(overlay)}
      {/* Keep the tab mounted under an overlay. Otherwise every chat is read again on the way back. */}
      {detail?.view !== "history" && (
        <View style={{ flex: 1, minHeight: 0, display: overlay ? "none" : "flex" }}>
          {run ? null : tab !== "board" ? (
            <Top title={tabTitles[tab]} back={up} backLabel="Back to the previous view" />
          ) : wide ? (
            <Top title={title} back={leave} backLabel="Back to the previous view">
              <Button icon="Search" name="Search chats" action={() => visit("log")} />
              <Button icon="FlaskConical" name="Experiments" action={() => visit("runs")} />
              <Button icon="History" name="Revision history" action={() => visit("history")} />
            </Top>
          ) : (
            <BoardHeader title={title} spaces={spaces} visit={visit} manage={() => setOverlay({ view: "menu" })} />
          )}
          {error && (
            <>
              <Hint text={errorText(error)} />
              <Button
                text="Retry"
                action={() => {
                  void refresh();
                  if (head) void page.refetch();
                }}
              />
            </>
          )}
          <JournalView
            tab={tab}
            compact={!wide && tab === "board"}
            run={run}
            openRun={setRun}
            reference={reference}
            call={call}
            runCursor={state.data?.runCursor}
            progress={state.data?.progress}
            openAgent={openAgent}
            board={(onExperiment) =>
              page.data ? (
                <Page key="custom" detail={wide} source={page.data.html} data={live} onExperiment={onExperiment} />
              ) : state.isPending || head > 0 ? (
                <Label small muted style={{ padding: 16 }}>
                  Loading board…
                </Label>
              ) : null
            }
          />
        </View>
      )}
    </>
  );
}
