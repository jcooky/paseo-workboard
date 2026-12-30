import { useState } from "react";
import { Pressable, View } from "react-native";
import { ExternalLink, Icon } from "@getpaseo/plugin/client/ui";
import { stageAfter, stages, type Section, type Entry, type Stage, type Change } from "../shared/board";
import { ProgressBar } from "./tasks";
import { Button, Label, row, grow, useTheme } from "./ui";

export function Cards({
  section,
  entries,
  edit,
  save,
  pending,
  open,
}: {
  section: Section;
  entries: Entry[];
  edit: (entry: Entry) => void;
  save: (patch: Change) => Promise<boolean>;
  pending: boolean;
  open: (agentId: string) => void;
}) {
  const { colors: c } = useTheme();
  const [filter, select] = useState<Stage | null>(null);
  const todo = section.kind === "todo";
  const research = section.kind === "research";
  const visible = entries.filter((entry) => !filter || entry.card.stage === filter);
  const colors = { inbox: c.foregroundMuted, active: c.statusWarning, done: c.statusSuccess };
  if (!entries.length)
    return (
      <Label small muted>
        {research
          ? "자료나 대화를 카드로 모아 보세요."
          : todo
            ? "할 일을 추가하면 완료율이 표시됩니다."
            : "메모나 링크를 남겨 보세요."}
      </Label>
    );
  return (
    <>
      {todo && (
        <ProgressBar
          tickets={entries.map(({ key, card }) => ({
            id: key,
            status: card.stage === "done" ? "done" : "not_started",
          }))}
        />
      )}
      {research && (
        <View style={{ ...row, flexWrap: "wrap", gap: 4 }}>
          {(Object.keys(stages) as Stage[]).map((stage) => (
            <Button
              key={stage}
              text={stages[stage] + " " + entries.filter((e) => e.card.stage === stage).length}
              action={() => select(filter === stage ? null : stage)}
              active={filter === stage}
              style={{ paddingHorizontal: 6 }}
            />
          ))}
        </View>
      )}
      {!visible.length && <Button text="전체 보기" action={() => select(null)} />}
      {visible.map((entry) => {
        const { key, card } = entry;
        const done = card.stage === "done";
        const patch = () =>
          void save({ [key]: { ...card, stage: todo ? (done ? "inbox" : "done") : stageAfter(card.stage) } });
        return (
          <View
            key={key}
            style={
              todo
                ? { gap: 4 }
                : {
                    gap: 6,
                    borderRadius: 9,
                    padding: 10,
                    backgroundColor: c.surface1,
                    borderColor: c.border,
                    borderWidth: 1,
                  }
            }
          >
            <View style={row}>
              {todo && (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: done, disabled: pending }}
                  accessibilityLabel={card.title}
                  disabled={pending}
                  onPress={patch}
                  style={{ minWidth: 26, minHeight: 30, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon
                    name={done ? "SquareCheck" : "Square"}
                    size={17}
                    color={done ? c.statusSuccess : c.foregroundMuted}
                  />
                </Pressable>
              )}
              <Pressable
                style={{ ...grow, minHeight: 28, justifyContent: "center" }}
                accessibilityRole="button"
                accessibilityLabel={card.title + " 편집"}
                onPress={() => edit(entry)}
              >
                <Label
                  strong={!todo}
                  muted={todo && done}
                  lines={3}
                  style={{ textDecorationLine: todo && done ? "line-through" : "none" }}
                >
                  {card.title}
                </Label>
              </Pressable>
              {research && (
                <Pressable
                  accessibilityLabel={card.title + " 단계 변경"}
                  accessibilityRole="button"
                  disabled={pending}
                  onPress={patch}
                  style={{ ...row, gap: 3, minHeight: 30 }}
                >
                  <Label small strong style={{ color: colors[card.stage] }}>
                    {stages[card.stage]}
                  </Label>
                  <Icon name="ChevronRight" size={12} color={colors[card.stage]} />
                </Pressable>
              )}
            </View>
            {!!card.body && (
              <Pressable onPress={() => edit(entry)} accessibilityRole="button" accessibilityLabel="메모 전체 보기">
                <Label muted lines={4}>
                  {card.body}
                </Label>
              </Pressable>
            )}
            {(!!card.url || !!card.agentId) && (
              <View style={{ ...row, flexWrap: "wrap" }}>
                {!!card.url && (
                  <ExternalLink href={card.url} accessibilityLabel={"출처 열기 " + card.url}>
                    <Label small style={{ color: c.accent }} lines={1}>
                      {card.url.split("/")[2]?.slice(0, 24)} ↗
                    </Label>
                  </ExternalLink>
                )}
                {!!card.agentId && <Button icon="MessagesSquare" text="원본 대화" action={() => open(card.agentId)} />}
              </View>
            )}
          </View>
        );
      })}
    </>
  );
}
