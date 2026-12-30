import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useAgents, useAgent, usePaseo, type AgentRef, type WorkspaceRef } from "@getpaseo/plugin/client";
import { buildLabel, type Action, type Result, type Run } from "../shared/protocol";
import { matches, previewText, readJournal, stages, turns, type Journal, type Turn } from "../shared/journal";
import { Button, Field, Label, grow, row, useTheme } from "./ui";
import { Conversation } from "./history";

type Feed = { items: Turn[]; loading?: boolean; error?: string };
type Api = (op: Action) => Promise<Result>;
type Change = (agent: string, payload: Partial<Feed>) => void;
function queue() {
  let count = 0;
  const waiters: (() => void)[] = [];
  return async function next<T>(work: () => Promise<T>) {
    if (count >= 3) await new Promise<void>((resolve) => waiters.push(resolve));
    count++;
    try {
      return await work();
    } finally {
      count--;
      waiters.shift()?.();
    }
  };
}
const Observer = memo(function Observer({
  agent,
  update,
  schedule,
}: {
  agent: AgentRef;
  update: Change;
  schedule: ReturnType<typeof queue>;
}) {
  const paseo = usePaseo();
  useEffect(() => {
    const timeline = paseo.agents.ref(agent).timeline;
    let active = true,
      busy = false,
      dirty = false,
      reset = 0;
    let old: Journal | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let subscription: ReturnType<typeof timeline.subscribe> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let connected = false;
    const post = (value: Partial<Feed>) => {
      if (active) update(agent.key, value);
    };
    const later = (clear = false) => {
      if (!active) return;
      if (clear) {
        old = undefined;
        reset++;
        post({ items: [], loading: true });
      }
      dirty = true;
      if (!busy && !timer) timer = setTimeout(refresh, 1600);
    };
    async function refresh() {
      timer = undefined;
      if (!active || busy) return;
      const generation = reset;
      const live = () => active && generation === reset;
      dirty = false;
      busy = true;
      try {
        const data = await readJournal(
          (options) =>
            schedule(() => {
              if (!live()) throw Error("읽기 취소");
              return timeline.refetch(options);
            }),
          old,
          live,
          (partial) => {
            if (live()) post({ items: turns(agent.key, partial.messages), loading: true });
          },
        );
        if (live()) {
          old = data;
          post({
            items: turns(agent.key, data.messages),
            loading: false,
            error: connected ? undefined : "실시간 연결 재시도 중",
          });
        }
      } catch (e) {
        if (live()) {
          post({ error: e instanceof Error ? e.message : String(e), loading: false });
          old = undefined;
          if (!dirty) timer = setTimeout(refresh, 15000);
        }
      } finally {
        busy = false;
        if (dirty) later();
      }
    }
    function disconnected() {
      if (!active || retry) return;
      connected = false;
      subscription?.();
      subscription = undefined;
      post({ error: "실시간 연결 재시도 중" });
      if (!old && !busy && !timer) later();
      retry = setTimeout(() => {
        retry = undefined;
        connect();
      }, 10000);
    }
    function connect() {
      try {
        subscription = timeline.subscribe(({ event }) => {
          if (event.type === "error") disconnected();
          else if (["replacement", "rewind", "subscription_restored"].includes(event.type)) later(true);
          else if (
            event.type.startsWith("turn_") ||
            (event.type === "timeline" && ["user_message", "assistant_message"].includes(event.item.type))
          )
            later();
        });
        void subscription.ready.then(() => {
          if (!active) return;
          connected = true;
          if (!old && !busy && !timer) void refresh();
          else later();
        }, disconnected);
      } catch {
        disconnected();
      }
    }
    connect();
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(retry);
      subscription?.();
    };
  }, [agent, paseo, update, schedule]);
  return null;
});
function AgentName({ agent }: { agent: AgentRef }) {
  const name = useAgent(agent, (a) => a.title || a.provider);
  return (
    <Label small muted lines={1} style={grow}>
      {name || "대화"}
    </Label>
  );
}
const when = (at: string) =>
  new Date(at).toLocaleString("ko-KR", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
const snippet = (s: string) =>
  s
    .slice(0, 1400)
    .replace(/\[([^\]]{1,300})\]\([^)]+\)/g, "$1")
    .replace(/[*#`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
const status = { planned: "계획", running: "진행 중", completed: "완료", failed: "실패", canceled: "취소" };
function Runs({ items, inspect }: { items: Run[]; inspect: (id: string) => void }) {
  const { colors: c } = useTheme();
  const groups = new Map<string, Run[]>();
  for (const r of items) {
    const list = groups.get(r.topic) ?? [];
    list.push(r);
    groups.set(r.topic, list);
  }
  return (
    <>
      {Array.from(groups, ([topic, group]) => (
        <View key={topic} style={{ gap: 6, paddingVertical: 6 }}>
          <Label strong>{topic}</Label>
          {group.map((r) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => inspect(r.id)}
              key={r.id}
              style={{ padding: 10, borderRadius: 8, gap: 4, backgroundColor: c.surface1 }}
            >
              <View style={row}>
                <Label
                  small
                  strong
                  style={{
                    color:
                      r.status === "failed" ? c.statusDanger : r.status === "completed" ? c.statusSuccess : c.accent,
                  }}
                >
                  {stages[r.stage]} / {status[r.status]}
                </Label>
                <Label small muted style={{ ...grow, textAlign: "right" }}>
                  {when(r.at)}
                </Label>
              </View>
              <Label strong>{r.title}</Label>
              <Label muted lines={3}>
                {r.note}
              </Label>
              <Label small muted>
                {r.id} / 기록 {r.version}개
              </Label>
            </Pressable>
          ))}
        </View>
      ))}
    </>
  );
}
async function allRuns(call: Api, id?: string) {
  const records: Run[] = [];
  let before: number | undefined;
  for (;;) {
    const page = await call({ op: "experiments", id, before });
    records.push(...(page.runs ?? []));
    if (!page.more) return records;
    const last = records.at(-1)?.seq;
    if (!last || (before && last >= before)) throw Error("실험 목록의 위치를 확인할 수 없습니다.");
    before = last;
  }
}

export type Tab = "log" | "runs" | "board";
export function JournalView({
  reference,
  call,
  openAgent,
  runCursor,
  board,
  tab,
  select,
}: {
  tab: Tab;
  select: (tab: Tab) => void;
  reference: WorkspaceRef;
  call: Api;
  openAgent?: (ref: AgentRef) => void;
  runCursor?: number;
  board: React.ReactNode;
}) {
  const { colors: c } = useTheme();
  const agents = useAgents({
    where: (a) => a.workspace.key === reference.key && !a.background,
    orderBy: ["lastActivityAt", "desc"],
  });
  const [feeds, set] = useState<Record<string, Feed>>({});
  useEffect(() => {
    const activeKeys = new Set(agents.map((agent) => agent.key));
    set((old) =>
      Object.keys(old).every((key) => activeKeys.has(key))
        ? old
        : Object.fromEntries(Object.entries(old).filter(([key]) => activeKeys.has(key))),
    );
  }, [agents]);
  const update = useCallback<Change>(
    (key, patch) => set((s) => ({ ...s, [key]: { ...(s[key] ?? { items: [] }), ...patch } })),
    [],
  );
  const schedule = useMemo(queue, []);

  const [query, search] = useState("");
  const [stage, choose] = useState("");
  const [limit, more] = useState(40);
  const [expanded, expand] = useState("");
  const [chat, show] = useState<AgentRef>();
  const [run, inspect] = useState<string>();
  const list = useQuery({
    queryKey: ["workboard-runs", reference.key, runCursor],
    queryFn: () => allRuns(call),
    enabled: runCursor !== undefined,
    gcTime: 0,
    retry: 1,
  });
  const detail = useQuery({
    queryKey: ["workboard-runs", reference.key, runCursor, run],
    queryFn: () => allRuns(call, run),
    enabled: !!run,
    gcTime: 0,
    retry: 1,
  });
  const entries = useMemo(
    () => agents.flatMap((a) => feeds[a.key]?.items ?? []).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    [agents, feeds],
  );
  const byKey = new Map(agents.map((a) => [a.key, a]));
  const q = query.trim().toLowerCase();
  const experiments = tab === "runs";
  const results = entries.filter(
    (t) => matches(t, q) && (!experiments || (stage ? t.stages.some((s) => s === stage) : t.stages.length)),
  );
  const runs = (list.data ?? []).filter(
    (r) => (!stage || stage === r.stage) && [r.topic, r.title, r.id, r.note].join(" ").toLowerCase().includes(q),
  );
  const pending = agents.some((a) => !feeds[a.key] || feeds[a.key].loading);
  const errors = agents.filter((a) => feeds[a.key]?.error);
  const viewChat = chat && byKey.get(chat.key);
  return (
    <>
      {agents.map((a) => (
        <Observer key={a.key} agent={a} update={update} schedule={schedule} />
      ))}
      <View style={{ ...row, paddingHorizontal: 9, paddingVertical: 6, borderBottomWidth: 1, borderColor: c.border }}>
        {(["log", "runs", "board"] as const).map((key, i) => (
          <Button
            key={key}
            active={tab === key}
            name={["대화 흐름", "실험 목록", "HTML 보드"][i]}
            text={["흐름 " + entries.length, "실험 " + (list.data?.length ?? 0), "보드"][i]}
            style={grow}
            action={() => {
              select(key);
              show(undefined);
              inspect(undefined);
              expand("");
              more(40);
              choose("");
              search("");
            }}
          />
        ))}
      </View>
      {tab === "board" ? (
        board
      ) : viewChat ? (
        <Conversation
          reference={viewChat}
          back={() => show(undefined)}
          open={openAgent ? () => openAgent(viewChat) : undefined}
        />
      ) : run ? (
        <ScrollView contentContainerStyle={{ gap: 10, padding: 12 }}>
          <Button icon="ArrowLeft" text="실험 목록" action={() => inspect(undefined)} />
          <Label strong>{run}</Label>
          {detail.isPending && <Label muted>기록을 읽는 중…</Label>}
          {detail.error && <Label>{detail.error.message}</Label>}
          {detail.data?.map((r) => (
            <View key={r.seq} style={{ paddingVertical: 8, borderTopWidth: 1, borderColor: c.border, gap: 6 }}>
              <Label strong>
                {r.topic} / {r.title}
              </Label>
              <Label small>
                {stages[r.stage]} / {status[r.status]} / {when(r.at)}
              </Label>
              <Label>{r.note}</Label>
              <Label muted small>
                {r.author}
              </Label>
            </View>
          ))}
        </ScrollView>
      ) : (
        <ScrollView
          key={tab}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 8, padding: 12, paddingBottom: 28 }}
        >
          <Field
            placeholder={experiments ? "주제, 실험명, 결과 검색" : "전체 질문과 답변 검색"}
            value={query}
            onChangeText={(text) => {
              search(text);
              more(40);
            }}
          />
          {pending && (
            <Label small muted>
              이전 대화를 불러오는 중…
            </Label>
          )}
          {errors.map((a) => (
            <Label key={a.key} small style={{ color: c.statusWarning }}>
              {feeds[a.key].error}
            </Label>
          ))}
          {experiments ? (
            <>
              <View style={{ ...row, flexWrap: "wrap", gap: 4 }}>
                {Object.entries({ "": "전체", ...stages }).map(([id, name]) => (
                  <Button
                    key={id}
                    text={name}
                    active={stage === id}
                    action={() => {
                      choose(id);
                      more(40);
                    }}
                  />
                ))}
              </View>
              {list.error && <Label>{list.error.message}</Label>}
              {runs.length > 0 ? (
                <Runs items={runs} inspect={inspect} />
              ) : (
                <Label small muted>
                  {list.isPending ? "실험 기록 확인 중…" : "해당하는 실행 기록이 없습니다."}
                </Label>
              )}
              <Label strong style={{ marginTop: 10 }}>
                대화에서 언급된 실험 {results.length}
              </Label>
              <Label muted small>
                키워드로 찾은 관련 대화입니다. 계획과 예시도 포함됩니다.
              </Label>
            </>
          ) : (
            <View style={row}>
              <Label strong style={grow}>
                {agents.length}개 대화 / 질문과 응답 {results.length}건
              </Label>
              <Label small muted>
                {buildLabel}
              </Label>
            </View>
          )}
          {!results.length && !pending && (
            <Label muted>
              {q || experiments ? "일치하는 대화가 없습니다." : "첫 질문부터 이곳에 자동으로 표시합니다."}
            </Label>
          )}
          {results.slice(0, limit).map((t) => {
            const agent = byKey.get(t.agent)!;
            const opened = expanded === t.key;
            const last = t.answers.at(-1);
            const focus = previewText(t, q);
            return (
              <View key={t.key} style={{ gap: 6, paddingVertical: 8, borderTopWidth: 1, borderColor: c.border }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: opened }}
                  onPress={() => expand(opened ? "" : t.key)}
                  style={{ gap: 6 }}
                >
                  <View style={row}>
                    <AgentName agent={agent} />
                    <Label muted small>
                      {when(t.at)}
                    </Label>
                  </View>
                  <Label strong lines={opened ? undefined : 2}>
                    {opened ? t.prompt : snippet(t.prompt)}
                  </Label>
                  {!opened && focus && (
                    <Label muted lines={3}>
                      {snippet(focus)}
                    </Label>
                  )}
                  <View style={{ ...row, flexWrap: "wrap" }}>
                    {experiments &&
                      t.stages.map((s) => (
                        <Label key={s} small style={{ color: c.accent }}>
                          {stages[s]}
                        </Label>
                      ))}
                    <Label small muted>
                      {opened ? "접기" : last ? "응답 " + t.answers.length + "개 펼치기" : "응답 대기"}
                    </Label>
                  </View>
                </Pressable>
                {opened && (
                  <>
                    <Button icon="MessagesSquare" text="원본 대화" action={() => show(agent)} />
                    {t.answers.map((m) => (
                      <View key={m.seq} style={{ borderLeftWidth: 2, borderColor: c.border, paddingLeft: 8, gap: 4 }}>
                        <Label small muted>
                          {when(m.at)}
                        </Label>
                        <Label>{m.text}</Label>
                      </View>
                    ))}
                  </>
                )}
              </View>
            );
          })}
          {results.length > limit && (
            <Button text={"이전 기록 더 보기 (" + (results.length - limit) + ")"} action={() => more(limit + 40)} />
          )}
        </ScrollView>
      )}
    </>
  );
}
