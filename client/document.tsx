import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRpc, type AgentRef, type WorkspaceRef } from "@getpaseo/plugin/client";
import { Icon, copyText } from "@getpaseo/plugin/client/ui";
import { boardRpc } from "../shared/rpc";
import type { Action, Result, Stamp, Signal, Draft } from "../shared/protocol";
import { Button, Field, Label, Top, grow, row, useTheme } from "./ui";
import { JournalView, type Tab } from "./journal";
import type { Destination } from "./details";
import { buildLabel } from "../shared/protocol";
import { Page } from "./frame";

type Mode = "menu" | "view" | "targets" | "edit" | "history" | "project";
const stub =
  '<main id="board" style="padding: 16px">\n  <h2>Workboard</h2>\n  <p>Customize this page for your task.</p>\n</main>';
const empty: Signal[] = [];
type Api = (op: Action) => Promise<Result>;
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const stamp = (value: string) => new Date(value).toLocaleString("en-US");
function Source({ text }: { text: string }) {
  const { colors: c, fontSize } = useTheme();
  return (
    <Text
      selectable
      style={{
        color: c.foreground,
        fontFamily: "monospace",
        fontSize: fontSize?.sm ?? 12,
        backgroundColor: c.surface1,
        padding: 10,
      }}
    >
      {text}
    </Text>
  );
}
function Hint({ text }: { text: string }) {
  const { colors: c } = useTheme();
  return (
    <Label small style={{ color: c.statusWarning, padding: 9 }}>
      {text}
    </Label>
  );
}

function History({
  call,
  back,
  head,
  refresh,
  callKey,
}: {
  callKey: string;
  call: Api;
  back: () => void;
  head: number;
  refresh: () => Promise<void>;
}) {
  const { colors: c } = useTheme();
  const [before, older] = useState<number>();
  const [choice, select] = useState<Stamp | Draft>();
  const [confirm, ask] = useState(false);
  const list = useQuery({
    queryKey: ["history", callKey, head, before],
    queryFn: () => call({ op: "history", before, limit: 20 }),
    staleTime: 0,
  });
  const detail = useQuery({
    queryKey: ["compare", callKey, head, choice],
    enabled: !!choice,
    queryFn: async () => {
      if (!choice) return null;
      const isDraft = "id" in choice;
      const orig = await call(isDraft ? { op: "read", draft: choice.id } : { op: "read", version: choice.version });
      const diff = await call({
        op: "diff",
        from: isDraft ? choice.base : choice.version === head ? choice.parent : choice.version,
        to: head,
      });
      return { ...orig, diff: diff.diff };
    },
  });
  const restore = useMutation({
    mutationFn: async (v: number) => {
      const result = await call({ op: "restore", base: head, version: v, reason: "Restore from history" });
      await refresh();
      if (result.conflict) throw Error(result.conflict);
      back();
    },
  });
  const rows = list.data?.versions ?? [];
  return (
    <>
      <Top
        title={choice ? "Compare changes" : "Revision history / " + buildLabel}
        back={
          choice
            ? () => {
                select(undefined);
                ask(false);
                restore.reset();
              }
            : back
        }
      />
      <ScrollView contentContainerStyle={{ gap: 10, padding: 12 }}>
        {(list.error || detail.error || restore.error) && (
          <Hint text={errorText(list.error || detail.error || restore.error)} />
        )}
        {choice ? (
          <>
            <Label strong>{choice.reason}</Label>
            <Label muted small>
              {choice.author} / {stamp(choice.at)}
            </Label>
            {"id" in choice ? (
              <Hint text={choice.cause + " / Draft " + choice.id} />
            ) : (
              choice.version !== head && (
                <Button
                  icon="History"
                  text={confirm ? "Confirm restore as a new revision" : "Restore revision #" + choice.version}
                  disabled={restore.isPending}
                  action={() => (confirm ? restore.mutate(choice.version) : ask(true))}
                />
              )
            )}
            {detail.data && (
              <>
                <Label strong>
                  {"id" in choice
                    ? "Changes since you started editing"
                    : choice.version === head
                      ? "Changes since the previous revision"
                      : "Differences from the current revision"}
                </Label>
                <Source text={detail.data.diff ?? ""} />
                <Label strong>{"id" in choice ? "Unsaved draft" : "Original HTML"}</Label>
                {detail.data.changes ? (
                  detail.data.changes.map((change) => (
                    <View key={change.target} style={{ gap: 6 }}>
                      <Label small muted>
                        #{change.target}
                      </Label>
                      <Source text={change.html} />
                    </View>
                  ))
                ) : (
                  <Source text={detail.data.html ?? ""} />
                )}
              </>
            )}
          </>
        ) : (
          <>
            {!before &&
              list.data?.drafts?.map((d) => (
                <Pressable
                  key={d.id}
                  onPress={() => select(d)}
                  accessibilityRole="button"
                  style={{ backgroundColor: c.surface1, padding: 9, borderRadius: 8 }}
                >
                  <Label strong>
                    Conflict draft {d.id} / {d.target ? "#" + d.target : "Full page"}
                  </Label>
                  <Label small muted>
                    {d.cause}
                  </Label>
                </Pressable>
              ))}
            {rows.map((v) => (
              <Pressable
                key={v.version}
                onPress={() => select(v)}
                accessibilityRole="button"
                style={{ borderBottomWidth: 1, borderColor: c.border, gap: 4, paddingVertical: 8 }}
              >
                <Label strong>
                  Revision #{v.version} {v.target ? "#" + v.target : "Full page"} {v.reason}
                </Label>
                <Label small muted>
                  {v.author}
                </Label>
                <Label small muted>
                  {stamp(v.at)}
                  {v.base !== v.parent ? " / Merged from #" + v.base : ""}
                </Label>
              </Pressable>
            ))}
            {!rows.length && !list.isPending && <Label muted>No saved revisions.</Label>}
            {rows.length > 0 && rows[rows.length - 1].version > 1 && (
              <Button text="Older revisions" action={() => older(rows[rows.length - 1].version)} />
            )}
            {!!before && <Button text="Latest revisions" action={() => older(undefined)} />}
          </>
        )}
      </ScrollView>
    </>
  );
}

function Project({
  call,
  back,
  refresh,
  callKey,
}: {
  call: Api;
  back: () => void;
  refresh: () => Promise<void>;
  callKey: string;
}) {
  const [history, set] = useState(false);
  const [choice, select] = useState<"export" | "import">();
  const info = useQuery({
    queryKey: ["project", callKey],
    queryFn: () => call({ op: "project", action: "status" }),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const save = useMutation({
    mutationFn: async (action: "export" | "import") => {
      const response = await call({
        op: "project",
        action,
        base: info.data?.version,
        token: info.data?.token,
        history,
      });
      if (response.conflict) throw Error(response.conflict);
      await refresh();
      await info.refetch();
      return response;
    },
    onSettled: () => select(undefined),
  });
  return (
    <>
      <Top title="Project files" back={back} />
      <ScrollView contentContainerStyle={{ gap: 12, padding: 14 }}>
        <Label strong>.paseo-workboard/board.html</Label>
        <Label muted>Files are saved in the selected workspace. Review them before committing to Git.</Label>
        {(info.error || save.error) && <Hint text={errorText(info.error || save.error)} />}
        {info.data && (
          <>
            <Label small>
              Revision #{info.data.version} / {info.data.file ? "File exists" : "No file"}
            </Label>
            <Button
              icon={history ? "SquareCheck" : "Square"}
              text="Include HTML history"
              action={() => {
                set(!history);
                select(undefined);
              }}
              disabled={save.isPending}
            />
            {history && (
              <Hint text="history.jsonl includes previous content and author IDs. Only an empty board can import full history." />
            )}
            <Label small muted>
              Exports exclude chats, experiments, live data and conflict drafts.
              Scripts in imported HTML run in an isolated frame.
            </Label>
            {choice ? (
              <>
                <Hint
                  text={
                    choice === "import"
                      ? "Only import HTML you trust. Import it into this board?"
                      : info.data.file
                        ? "Replace existing project files?"
                        : "Write files to the project?"
                  }
                />
                <Button text="Confirm" active action={() => save.mutate(choice)} disabled={save.isPending} />
                <Button text="Cancel" action={() => select(undefined)} disabled={save.isPending} />
              </>
            ) : (
              <>
                <Button
                  text="Export"
                  icon="Upload"
                  active
                  action={() => select("export")}
                  disabled={!info.data.version}
                />
                <Button text="Import" icon="Download" action={() => select("import")} disabled={!info.data.file} />
              </>
            )}
          </>
        )}
        <Button
          text="Refresh file status"
          action={() => {
            select(undefined);
            save.reset();
            void info.refetch();
          }}
          disabled={save.isPending}
        />
        {!!save.data && <Label>{save.data.summary}</Label>}
      </ScrollView>
    </>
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
  detail?: { view: Destination; back: () => void };
  showDetails: (view: Destination) => void;
  openAgent?: (ref: AgentRef) => void;
}) {
  const { colors: c } = useTheme();
  const rpc = useRpc(boardRpc);
  const call: Api = async (action) =>
    JSON.parse(await rpc({ workspaceId: reference.id, request: JSON.stringify(action) }));
  const cache = useQueryClient();
  const key = ["workboard-doc", reference.key];
  const [run, inspect] = useState<string>();
  const [inline, setInline] = useState<Destination>();
  const entry = detail?.view ?? inline;
  const wide = !!entry;
  const [tab, select] = useState<Tab>(detail && detail.view !== "history" ? detail.view : "board");
  const [mode, setMode] = useState<Mode>(detail?.view === "history" ? "history" : "view");
  function visit(view: Destination) {
    if (!wide) {
      try {
        showDetails(view);
        if (mode === "menu") setMode("view");
        return;
      } catch {
        // The workspace may not be available to this client's layout. Keep the views usable here.
        setInline(view);
      }
    }
    setMode(view === "history" ? "history" : "view");
    select(view === "history" ? "board" : view);
  }
  function leave() {
    if (detail) detail.back();
    else {
      setInline(undefined);
      select("board");
      setMode("view");
    }
  }
  function up() {
    if (entry && entry !== "board") leave();
    else {
      select("board");
      setMode("view");
    }
  }
  const [draft, setDraft] = useState("");
  const [base, setBase] = useState(0);
  const [target, setTarget] = useState("");
  const [selected, note] = useState("");
  const [reason, describe] = useState("");
  const [preview, showPreview] = useState(false);
  const [conflict, warn] = useState<Result>();
  const state = useQuery({
    queryKey: key,
    queryFn: async () => {
      const previous = cache.getQueryData<Result>(key);
      const current: Result = JSON.parse(
        await rpc({ workspaceId: reference.id, request: JSON.stringify({ op: "data" }), since: previous?.cursor }),
      );
      return {
        ...current,
        data: current.data ?? previous?.data ?? empty,
        progress: current.progress ?? previous?.progress,
      };
    },
    refetchInterval: mode === "view" ? 3000 : false,
    retry: 1,
  });
  const head = state.data?.version ?? 0;
  const doc = useQuery({
    queryKey: [...key, head],
    enabled: !!head,
    staleTime: Infinity,
    queryFn: () => call({ op: "read", version: head }),
  });
  const live = state.data?.data ?? empty;
  const refresh = () => cache.invalidateQueries({ queryKey: key, exact: true });
  const start = (content: string, id = "", from = head) => {
    setTarget(id);
    setDraft(content);
    setBase(from);
    describe("");
    warn(undefined);
    showPreview(false);
    setMode("edit");
  };
  function back() {
    if (mode === "edit") select("board");
    setMode("view");
    save.reset();
    void refresh();
  }
  const save = useMutation({
    mutationFn: async () => {
      const edit = { base, html: draft, reason: reason.trim() || "Edit HTML" };
      const res = await call(target ? { op: "patch", target, ...edit } : { op: "write", ...edit });
      if (res.conflict) {
        warn(res);
        await refresh();
        return;
      }
      back();
    },
  });
  if (mode === "menu") {
    const itemStyle = { justifyContent: "flex-start", minHeight: 40, backgroundColor: c.surface0 } as const;
    return (
      <>
        <Top title="Manage board" back={back} />
        <ScrollView contentContainerStyle={{ padding: 10, gap: 3 }}>
          <Button
            style={itemStyle}
            icon="Code"
            text="Edit HTML"
            disabled={state.isPending || !!state.error || (!!head && !doc.data)}
            action={() => start(doc.data?.html ?? stub)}
          />
          <Button
            style={itemStyle}
            icon="Scan"
            text="Editable regions"
            disabled={!head || !doc.data}
            action={() => {
              note("");
              setMode("targets");
            }}
          />
          <Button
            style={itemStyle}
            icon="History"
            name="Revision history"
            text={"Revision history" + (head ? " #" + head : "")}
            action={() => visit("history")}
          />
          <Button style={itemStyle} icon="GitBranch" text="Project files" action={() => setMode("project")} />
          <View style={{ height: 1, backgroundColor: c.border, marginVertical: 6 }} />
          {!!head && (
            <Button
              style={itemStyle}
              icon="ListChecks"
              text="Automatic summary"
              action={() => {
                select("summary");
                setMode("view");
              }}
            />
          )}
          <Label small muted style={{ padding: 10 }}>
            Workboard {buildLabel}
          </Label>
        </ScrollView>
      </>
    );
  }
  if (mode === "targets")
    return (
      <>
        <Top title="Editable regions" back={back} />
        <ScrollView contentContainerStyle={{ gap: 12, padding: 12 }}>
          <Label small muted>
            IDs help coordinate edits. Anyone can contribute to any region. Give each HTML element, style block and
            script its own ID to edit them together.
          </Label>
          {!doc.data?.ids?.length && <Label>Add unique IDs and explicit closing tags to the HTML.</Label>}
          {doc.data?.ids?.map((id) => (
            <View key={id} style={{ ...row, flexWrap: "wrap" }}>
              <Label strong style={grow}>
                #{id}
              </Label>
              <Button
                icon="Copy"
                text="Copy request"
                name={"Copy request for #" + id}
                action={async () => {
                  try {
                    await copyText(
                      "Please help with #" +
                        id +
                        " on Workboard. Read the latest document and edit related regions as needed. Use workboard_patch for one change or workboard_patch_many for related HTML, CSS and JS edits. If changes conflict, preserve both contributions and suggest separate IDs where useful.",
                    );
                    note("Copied the request for #" + id + ".");
                  } catch (e) {
                    note(errorText(e));
                  }
                }}
              />
              <Button
                icon="Code"
                name={"Edit #" + id}
                action={async () => {
                  try {
                    const item = await call({ op: "read", target: id, version: head });
                    start(item.html ?? "", id, item.version);
                  } catch (e) {
                    note(errorText(e));
                  }
                }}
              />
            </View>
          ))}
          {!!selected && <Label small>{selected}</Label>}
        </ScrollView>
      </>
    );
  if (mode === "history")
    return <History callKey={reference.key} call={call} head={head} refresh={refresh} back={wide ? up : back} />;
  if (mode === "project") return <Project callKey={reference.key} call={call} refresh={refresh} back={back} />;
  if (mode === "edit")
    return (
      <>
        <Top title={(target ? "#" + target : "Edit") + " #" + base} back={back}>
          <Button
            icon={preview ? "Code" : "Eye"}
            name={preview ? "Source" : "Preview"}
            action={() => showPreview(!preview)}
          />
          <Button
            active
            text="Save"
            disabled={save.isPending || (!target && !draft.trim()) || !!conflict}
            action={() => save.mutate()}
          />
        </Top>
        {save.error && <Hint text={errorText(save.error)} />}
        {conflict && (
          <ScrollView style={{ maxHeight: 240 }} contentContainerStyle={{ gap: 6, padding: 8 }}>
            <Hint text={conflict.conflict + " " + conflict.advice} />
            <Source text={conflict.diff ?? ""} />
            <Button
              text="Keep draft and open latest"
              disabled={!doc.data?.html || doc.data.version !== head || head === base}
              action={() => start(doc.data?.html ?? "")}
            />
          </ScrollView>
        )}
        {preview ? (
          <Page source={draft} data={live} />
        ) : (
          <View style={{ flex: 1, padding: 8, gap: 8 }}>
            {!!target && (
              <Label small muted>
                Only the HTML inside #{target} can be edited here. The preview shows this region alone.
              </Label>
            )}
            <Field placeholder="Reason for change" maxLength={240} value={reason} onChangeText={describe} />
            <Field
              placeholder="HTML"
              value={draft}
              onChangeText={setDraft}
              autoCapitalize="none"
              autoCorrect={false}
              multiline
              style={{ flex: 1, fontFamily: "monospace", fontSize: 13 }}
            />
          </View>
        )}
      </>
    );
  return (
    <>
      {run ? null : tab === "board" && wide ? (
        <Top title={title} back={leave} backLabel="Back to the previous view">
          <Button icon="Search" name="Search chats" action={() => visit("log")} />
          <Button icon="FlaskConical" name="Experiments" action={() => visit("runs")} />
          <Button icon="History" name="Revision history" action={() => visit("history")} />
        </Top>
      ) : tab === "board" ? (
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
          <Button icon="Ellipsis" name="Manage board" action={() => setMode("menu")} />
        </View>
      ) : (
        <Top
          title={tab === "runs" ? "Experiments" : tab === "log" ? "Chat history" : "Automatic summary"}
          back={up}
          backLabel="Back to the previous view"
        />
      )}
      {(state.error || doc.error) && (
        <>
          <Hint text={errorText(state.error || doc.error)} />
          <Button
            text="Retry"
            action={() => {
              void refresh();
              if (head) void doc.refetch();
            }}
          />
        </>
      )}
      <JournalView
        tab={tab}
        compact={!wide && tab === "board"}
        run={run}
        inspect={inspect}
        reference={reference}
        call={call}
        runCursor={state.data?.runCursor}
        progress={state.data?.progress}
        openAgent={openAgent}
        board={(onExperiment) =>
          doc.data?.html ? (
            <Page key="custom" detail={wide} source={doc.data.html} data={live} onExperiment={onExperiment} />
          ) : state.isPending || head > 0 ? (
            <Label small muted style={{ padding: 16 }}>
              Loading board…
            </Label>
          ) : null
        }
      />
    </>
  );
}
