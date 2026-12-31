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

type Mode = "menu" | "view" | "targets" | "legacy" | "edit" | "history" | "project";
const stub =
  '<main id="board" style="padding: 16px">\n  <h2>Workboard</h2>\n  <p>작업에 맞게 이 화면을 바꿔 보세요.</p>\n</main>';
const empty: Signal[] = [];
type Api = (op: Action) => Promise<Result>;
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const stamp = (value: string) => new Date(value).toLocaleString();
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
      const result = await call({ op: "restore", base: head, version: v, reason: "이력에서 복원" });
      await refresh();
      if (result.conflict) throw Error(result.conflict);
      back();
    },
  });
  const rows = list.data?.versions ?? [];
  return (
    <>
      <Top
        title={choice ? "변경 비교" : "수정 이력 / " + buildLabel}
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
              <Hint text={choice.cause + " / 초안 " + choice.id} />
            ) : (
              choice.version !== head && (
                <Button
                  icon="History"
                  text={confirm ? "새 버전으로 복원 확인" : "문서 #" + choice.version + " 복원"}
                  disabled={restore.isPending}
                  action={() => (confirm ? restore.mutate(choice.version) : ask(true))}
                />
              )
            )}
            {detail.data && (
              <>
                <Label strong>
                  {"id" in choice
                    ? "편집 시작 후 바뀐 내용"
                    : choice.version === head
                      ? "직전 버전에서 바뀐 내용"
                      : "현재 버전과의 차이"}
                </Label>
                <Source text={detail.data.diff ?? ""} />
                <Label strong>{"id" in choice ? "저장되지 않은 초안" : "원본 HTML"}</Label>
                <Source text={detail.data.html ?? ""} />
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
                    충돌 초안 {d.id} / {d.target ? "#" + d.target : "전체"}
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
                  문서 #{v.version} {v.target ? "#" + v.target : "전체"} {v.reason}
                </Label>
                <Label small muted>
                  {v.author}
                </Label>
                <Label small muted>
                  {stamp(v.at)}
                  {v.base !== v.parent ? " / 문서 #" + v.base + "에서 병합" : ""}
                </Label>
              </Pressable>
            ))}
            {!rows.length && !list.isPending && <Label muted>저장된 버전이 없습니다.</Label>}
            {rows.length > 0 && rows[rows.length - 1].version > 1 && (
              <Button text="이전 버전" action={() => older(rows[rows.length - 1].version)} />
            )}
            {!!before && <Button text="최신 버전" action={() => older(undefined)} />}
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
      <Top title="프로젝트 파일" back={back} />
      <ScrollView contentContainerStyle={{ gap: 12, padding: 14 }}>
        <Label strong>.paseo-workboard/board.html</Label>
        <Label muted>선택한 작업공간 폴더에 저장합니다. 코드와 함께 Git에 추가하기 전 내용을 확인하세요.</Label>
        {(info.error || save.error) && <Hint text={errorText(info.error || save.error)} />}
        {info.data && (
          <>
            <Label small>
              문서 #{info.data.version} / {info.data.file ? "기존 파일 있음" : "파일 없음"}
            </Label>
            <Button
              icon={history ? "SquareCheck" : "Square"}
              text="전체 HTML 이력 포함"
              action={() => {
                set(!history);
                select(undefined);
              }}
              disabled={save.isPending}
            />
            {history && (
              <Hint text="history.jsonl에 과거 내용과 작성자 ID가 포함됩니다. 전체 이력 가져오기는 빈 보드에서만 가능합니다." />
            )}
            <Label small muted>
              대화 흐름, 실험 기록, 실시간 수치와 충돌 초안은 내보내지 않습니다. 가져온 HTML의 스크립트가 격리된
              화면에서 실행됩니다.
            </Label>
            {choice ? (
              <>
                <Hint
                  text={
                    choice === "import"
                      ? "신뢰하는 HTML인지 확인하세요. 보드에 가져올까요?"
                      : info.data.file
                        ? "기존 프로젝트 파일을 교체할까요?"
                        : "프로젝트에 파일을 쓸까요?"
                  }
                />
                <Button text="확인" active action={() => save.mutate(choice)} disabled={save.isPending} />
                <Button text="취소" action={() => select(undefined)} disabled={save.isPending} />
              </>
            ) : (
              <>
                <Button
                  text="내보내기"
                  icon="Upload"
                  active
                  action={() => select("export")}
                  disabled={!info.data.version}
                />
                <Button text="가져오기" icon="Download" action={() => select("import")} disabled={!info.data.file} />
              </>
            )}
          </>
        )}
        <Button
          text="파일 상태 새로고침"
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
  legacy,
  openAgent,
}: {
  reference: WorkspaceRef;
  title: string;
  spaces?: () => void;
  detail?: { view: Destination; back: () => void };
  showDetails: (view: Destination) => void;
  legacy: React.ReactNode;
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
      const edit = { base, html: draft, reason: reason.trim() || "HTML 편집" };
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
        <Top title="보드 관리" back={back} />
        <ScrollView contentContainerStyle={{ padding: 10, gap: 3 }}>
          <Button
            style={itemStyle}
            icon="Code"
            text="HTML 편집"
            disabled={state.isPending || !!state.error || (!!head && !doc.data)}
            action={() => start(doc.data?.html ?? stub)}
          />
          <Button
            style={itemStyle}
            icon="Scan"
            text="편집 영역"
            disabled={!head || !doc.data}
            action={() => {
              note("");
              setMode("targets");
            }}
          />
          <Button
            style={itemStyle}
            icon="History"
            name="수정 이력"
            text={"수정 이력" + (head ? "  #" + head : "")}
            action={() => visit("history")}
          />
          <Button style={itemStyle} icon="GitBranch" text="프로젝트 파일" action={() => setMode("project")} />
          <View style={{ height: 1, backgroundColor: c.border, marginVertical: 6 }} />
          {!!head && (
            <Button
              style={itemStyle}
              icon="ListChecks"
              text="자동 요약"
              action={() => {
                select("summary");
                setMode("view");
              }}
            />
          )}
          <Button style={itemStyle} icon="MessagesSquare" text="대화 및 기존 보드" action={() => setMode("legacy")} />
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
        <Top title="편집 영역" back={back} />
        <ScrollView contentContainerStyle={{ gap: 12, padding: 12 }}>
          <Label small muted>
            ID는 협업을 위한 표시입니다. 누구나 다른 영역을 도울 수 있습니다. 함께 바꿀 HTML, style, script에는 각각
            ID를 붙이세요.
          </Label>
          {!doc.data?.ids?.length && <Label>HTML에 명시적인 닫는 태그와 고유한 id를 추가하세요.</Label>}
          {doc.data?.ids?.map((id) => (
            <View key={id} style={{ ...row, flexWrap: "wrap" }}>
              <Label strong style={grow}>
                #{id}
              </Label>
              <Button
                icon="Copy"
                text="요청 복사"
                name={id + " 요청 복사"}
                action={async () => {
                  try {
                    await copyText(
                      "Workboard에서 #" +
                        id +
                        " 중심으로 도와주세요. 최신 문서를 읽고 관련 영역도 필요하면 함께 수정하세요. 단일 변경은 workboard_patch, 관련 HTML, CSS, JS 변경은 workboard_patch_many로 묶어 주세요. 충돌하면 두 변경을 보존하고 필요하면 독립된 ID를 제안하세요.",
                    );
                    note("#" + id + " 요청을 복사했습니다.");
                  } catch (e) {
                    note(errorText(e));
                  }
                }}
              />
              <Button
                icon="Code"
                name={id + " 편집"}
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
  if (mode === "legacy")
    return (
      <>
        <Top title="대화 및 기존 보드" back={back} />
        <View style={grow}>{legacy}</View>
      </>
    );
  if (mode === "history")
    return <History callKey={reference.key} call={call} head={head} refresh={refresh} back={wide ? up : back} />;
  if (mode === "project") return <Project callKey={reference.key} call={call} refresh={refresh} back={back} />;
  if (mode === "edit")
    return (
      <>
        <Top title={(target ? "#" + target : "편집") + " #" + base} back={back}>
          <Button
            icon={preview ? "Code" : "Eye"}
            name={preview ? "소스" : "미리보기"}
            action={() => showPreview(!preview)}
          />
          <Button
            active
            text="저장"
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
              text="초안을 이력에 남기고 최신 문서 열기"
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
                #{target} 안쪽 HTML만 수정합니다. 미리보기에는 이 영역만 표시됩니다.
              </Label>
            )}
            <Field placeholder="변경 이유" maxLength={240} value={reason} onChangeText={describe} />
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
        <Top title={title} back={leave} backLabel="이전 화면으로 돌아가기">
          <Button icon="Search" name="대화 검색" action={() => visit("log")} />
          <Button icon="FlaskConical" name="실험 목록" action={() => visit("runs")} />
          <Button icon="History" name="수정 이력" action={() => visit("history")} />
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
            accessibilityLabel={spaces ? "작업공간 전환" : title}
          >
            <Label lines={1} strong style={{ flexShrink: 1 }}>
              {title}
            </Label>
            {spaces && <Icon name="ChevronsUpDown" color={c.foregroundMuted} size={13} />}
          </Pressable>
          <Button icon="Maximize2" text="자세히" name="보드 자세히 보기" action={() => visit("board")} />
          <Button icon="Search" name="대화 검색" action={() => visit("log")} />
          <Button icon="FlaskConical" name="실험 목록" action={() => visit("runs")} />
          <Button icon="Ellipsis" name="보드 관리" action={() => setMode("menu")} />
        </View>
      ) : (
        <Top
          title={tab === "runs" ? "실험 목록" : tab === "log" ? "대화 기록" : "자동 요약"}
          back={up}
          backLabel="이전 화면으로 돌아가기"
        />
      )}
      {(state.error || doc.error) && (
        <>
          <Hint text={errorText(state.error || doc.error)} />
          <Button
            text="다시 시도"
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
              보드를 읽는 중…
            </Label>
          ) : null
        }
      />
    </>
  );
}
