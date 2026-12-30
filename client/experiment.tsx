import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAgent, type AgentRef, type WorkspaceRef } from "@getpaseo/plugin/client";
import type { Action, Question, Result, Run } from "../shared/protocol";
import { questionIndex, stages, type Turn } from "../shared/journal";
import { Button, Field, Label, Top, grow, row, useTheme } from "./ui";

export function AgentName({ agent }: { agent: AgentRef }) {
  const name = useAgent(agent, (a) => a.title || a.provider);
  return (
    <Label small muted lines={1} style={grow}>
      {name || "대화"}
    </Label>
  );
}
export const when = (at: string) =>
  new Date(at).toLocaleString("ko-KR", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
export const status = { planned: "계획", running: "진행 중", completed: "완료", failed: "실패", canceled: "취소" };

type Props = {
  id: string;
  records?: Run[];
  error: Error | null;
  reference: WorkspaceRef;
  agents: readonly AgentRef[];
  feeds: Record<string, { items: Turn[]; loading?: boolean; error?: string }>;
  entries: Turn[];
  openAgent?: (ref: AgentRef) => void;
  call: (op: Action) => Promise<Result>;
  back: () => void;
};

function RunHistory({ records }: { records: Run[] }) {
  const { colors: c } = useTheme();
  return (
    <>
      <Label muted small>
        {records[0].id} / 기록 {records.length}개
      </Label>
      {records.map((r) => (
        <View key={r.seq} style={{ paddingVertical: 10, borderTopWidth: 1, borderColor: c.border, gap: 6 }}>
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
    </>
  );
}

export function ExperimentView({
  id,
  records,
  error,
  reference,
  agents,
  feeds,
  entries,
  openAgent,
  call,
  back,
}: Props) {
  const { colors: c } = useTheme();
  const cache = useQueryClient();
  const [history, setHistory] = useState(false);
  const [base, pick] = useState<number>();
  const [query, search] = useState("");
  const [limit, more] = useState(25);
  const [count, show] = useState(1);
  const link = useMutation({
    mutationFn: async (source: Question) => {
      if (base === undefined) return;
      const result = await call({ op: "link", id, source, base });
      await cache.invalidateQueries({ queryKey: ["workboard-runs", reference.key] });
      if (result.conflict) throw Error(result.conflict);
      show(1);
      pick(undefined);
    },
  });
  const run = records?.[0];
  const source = run?.source;
  const agent = agents.find((a) => a.id === source?.agentId);
  const feed = agent && feeds[agent.key];
  const start = source && agent && feed ? questionIndex(agent.id, feed.items, source) : -1;
  const q = query.trim().toLowerCase();
  const candidates = base === undefined ? [] : entries.filter((t) => t.question && t.prompt.toLowerCase().includes(q));
  const view = base !== undefined ? "picker" : history ? "history" : "question";
  const goBack = () => {
    if (base !== undefined) {
      pick(undefined);
      link.reset();
    } else if (history) setHistory(false);
    else back();
  };
  return (
    <>
      <Top
        title={view === "picker" ? "시작 질문 선택" : history ? "실험 기록" : (run?.title ?? id)}
        back={goBack}
        backLabel="뒤로가기"
      >
        {view === "question" && source && <Button icon="History" name="실험 기록" action={() => setHistory(true)} />}
      </Top>
      <ScrollView
        key={view + ":" + run?.linkVersion}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 12, padding: 14, paddingBottom: 28 }}
      >
        {error && <Label>{error.message}</Label>}
        {!error && !run && (
          <Label muted>{records ? "이 작업공간에서 실험을 찾을 수 없습니다." : "실험을 읽는 중…"}</Label>
        )}
        {run &&
          records &&
          (view === "picker" ? (
            <>
              <Field
                placeholder="시작 질문 검색"
                value={query}
                onChangeText={(s) => {
                  search(s);
                  more(25);
                }}
              />
              <Label small muted>
                질문을 선택하면 이 실험의 시작점으로 저장합니다.
              </Label>
              {link.error && <Label style={{ color: c.statusWarning }}>{link.error.message}</Label>}
              {!candidates.length && (
                <Label muted>
                  {agents.some((a) => !feeds[a.key] || feeds[a.key]?.loading)
                    ? "질문을 불러오는 중…"
                    : "일치하는 질문이 없습니다."}
                </Label>
              )}
              {candidates.slice(0, limit).map((t) => {
                const a = agents.find((a) => a.key === t.agent)!;
                return (
                  <Pressable
                    key={t.key}
                    accessibilityRole="button"
                    disabled={link.isPending}
                    style={{ gap: 4, borderTopWidth: 1, borderColor: c.border, paddingVertical: 8 }}
                    onPress={() => link.mutate({ agentId: a.id, ...t.question! })}
                  >
                    <View style={row}>
                      <AgentName agent={a} />
                      <Label muted small>
                        {when(t.at)}
                      </Label>
                    </View>
                    <Label lines={3}>{t.prompt}</Label>
                  </Pressable>
                );
              })}
              {candidates.length > limit && <Button text="이전 질문 더 보기" action={() => more(limit + 25)} />}
            </>
          ) : history ? (
            <RunHistory records={records} />
          ) : (
            <>
              {agent && feed && start >= 0 ? (
                <>
                  <View style={row}>
                    <AgentName agent={agent} />
                    {openAgent && <Button text="대화 탭 열기" icon="ExternalLink" action={() => openAgent(agent)} />}
                  </View>
                  {feed.items.slice(start, start + count).map((t, i) => (
                    <View key={t.key} style={{ gap: 12 }}>
                      <View style={{ backgroundColor: c.surface1, borderRadius: 10, padding: 12, gap: 5 }}>
                        <Label small style={{ color: c.accent }} strong>
                          {i === 0 ? "시작 질문" : "다음 질문"} / {when(t.at)}
                        </Label>
                        <Label strong>{t.prompt}</Label>
                      </View>
                      {t.answers.map((m) => (
                        <Label key={m.seq}>{m.text}</Label>
                      ))}
                      {!t.answers.length && (
                        <Label small muted>
                          이 질문에 표시할 응답이 없습니다.
                        </Label>
                      )}
                    </View>
                  ))}
                  {start + count < feed.items.length && (
                    <Button text="다음 질문 이어 보기" icon="ChevronDown" action={() => show(count + 1)} />
                  )}
                </>
              ) : (
                <Label muted>
                  {!source
                    ? "아직 연결된 시작 질문이 없습니다."
                    : agent && (!feed || feed.loading)
                      ? "시작 질문을 찾고 있습니다…"
                      : feed?.error || "연결된 질문을 현재 대화 기록에서 찾을 수 없습니다."}
                </Label>
              )}
              <Button
                text={source ? "시작 질문 변경" : "시작 질문 연결"}
                action={() => {
                  search("");
                  more(25);
                  pick(run.linkVersion ?? 0);
                }}
              />
              {(!source || start < 0) && <RunHistory records={records} />}
            </>
          ))}
      </ScrollView>
    </>
  );
}
