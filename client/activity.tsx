import { Icon, Modal } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { Activity } from "../shared/activity";
import { isDone } from "../shared/journal";
import { grow, Label, row, ThemeContext, useTheme } from "./ui";

function Status({ item, compact = false, others = 0 }: { item: Activity; compact?: boolean; others?: number }) {
  const { colors: c } = useTheme();
  const { counts, tone } = item;
  const color =
    tone === "danger"
      ? c.statusDanger
      : tone === "warning"
        ? c.statusWarning
        : tone === "live"
          ? c.statusSuccess
          : c.foregroundMuted;
  return (
    <View style={{ gap: 6 }}>
      <View style={row}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
        <Label small strong>
          {item.label}
        </Label>
        <Label small muted lines={1} style={grow}>
          {others ? "+" + others : ""}
        </Label>
        {counts && (
          <Label small strong>
            {counts.done} / {counts.total}
          </Label>
        )}
        {compact && <Icon name="ChevronRight" size={14} color={c.foregroundMuted} />}
      </View>
      {!!item.text && (compact || !item.tasks.some((task) => task.text === item.text)) && (
        <Label lines={compact ? 1 : undefined}>{item.text}</Label>
      )}
      {counts && (
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="Task progress"
          accessibilityValue={{ min: 0, now: counts.done, max: counts.total }}
          style={{ height: 4, borderRadius: 2, backgroundColor: c.border, overflow: "hidden" }}
        >
          <View style={{ height: 4, width: `${(100 * counts.done) / counts.total}%`, backgroundColor: c.accent }} />
        </View>
      )}
    </View>
  );
}

export function ActivityLine({ items }: { items: Activity[] }) {
  const theme = useTheme();
  const c = theme.colors;
  const [open, setOpen] = useState(false);
  if (!items.length && !open) return null;
  return (
    <>
      {items.length > 0 && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View task details"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(true)}
          style={({ pressed }) => ({
            paddingVertical: 10,
            paddingHorizontal: 16,
            borderBottomWidth: 1,
            borderBottomColor: c.border,
            backgroundColor: pressed ? c.surface1 : c.surface0,
          })}
        >
          <Status item={items[0]} compact others={items.length - 1} />
        </Pressable>
      )}
      <Modal title="Task details" open={open} onOpenChange={setOpen}>
        <Modal.Content>
          <ThemeContext.Provider value={theme}>
            {!items.length && <Label muted>No tasks to show.</Label>}
            {items.map((item, i) => (
              <View
                key={item.key}
                style={{
                  gap: 10,
                  borderTopColor: c.border,
                  borderTopWidth: i ? 1 : 0,
                  paddingTop: i ? 16 : 0,
                  marginTop: i ? 12 : 0,
                }}
              >
                <Label strong>{item.title}</Label>
                <Status item={item} />
                {item.tasks.map((task, index) => {
                  const done = isDone(task);
                  const active = !done && task.status === "in_progress" && item.active;
                  return (
                    // biome-ignore lint/suspicious/noArrayIndexKey: tasks have no ID and their text can repeat.
                    <View key={index} style={{ ...row, alignItems: "flex-start", gap: 9 }}>
                      <View style={{ paddingTop: 2 }}>
                        <Icon
                          name={done ? "CircleCheck" : active ? "Clock3" : "Circle"}
                          color={done ? c.statusSuccess : active ? c.accent : c.foregroundMuted}
                          size={15}
                        />
                      </View>
                      <Label style={grow} muted={done} strong={active}>
                        {task.text}
                      </Label>
                    </View>
                  );
                })}
              </View>
            ))}
          </ThemeContext.Provider>
        </Modal.Content>
      </Modal>
    </>
  );
}
