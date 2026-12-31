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
          ? "Save sources or chats as cards."
          : todo
            ? "Add tasks to track progress."
            : "Add a note or link."}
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
      {!visible.length && <Button text="Show all" action={() => select(null)} />}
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
                accessibilityLabel={"Edit " + card.title}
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
                  accessibilityLabel={"Change stage for " + card.title}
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
              <Pressable onPress={() => edit(entry)} accessibilityRole="button" accessibilityLabel="View full note">
                <Label muted lines={4}>
                  {card.body}
                </Label>
              </Pressable>
            )}
            {(!!card.url || !!card.agentId) && (
              <View style={{ ...row, flexWrap: "wrap" }}>
                {!!card.url && (
                  <ExternalLink href={card.url} accessibilityLabel={"Open source " + card.url}>
                    <Label small style={{ color: c.accent }} lines={1}>
                      {card.url.split("/")[2]?.slice(0, 24)} ↗
                    </Label>
                  </ExternalLink>
                )}
                {!!card.agentId && <Button icon="MessagesSquare" text="Original chat" action={() => open(card.agentId)} />}
              </View>
            )}
          </View>
        );
      })}
    </>
  );
}
