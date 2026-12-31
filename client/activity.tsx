import { useState } from "react";
import { View, Pressable, ScrollView } from "react-native";
import type { Activity } from "../shared/activity";
import { Label, grow, row, useTheme } from "./ui";

export function ActivityLine({ items }: { items: Activity[] }) {
  const { colors: c } = useTheme();
  const [expanded, setExpanded] = useState(false);
  if (!items.length) return null;
  const multi = items.length > 1;
  const line = (item: Activity, first: boolean) => {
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
      <View
        key={item.key}
        style={{
          gap: 5,
          paddingHorizontal: 16,
          paddingVertical: 10,
          borderBottomWidth: 1,
          borderBottomColor: c.border,
        }}
      >
        <View style={row}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
          <Label small strong>
            {item.label}
          </Label>
          <Label small muted lines={1} style={grow}>
            {multi ? item.title : ""}
          </Label>
          {counts && (
            <Label small strong>
              {counts.done} / {counts.total}
            </Label>
          )}
          {multi && first && (
            <Label small muted>
              {expanded ? "접기" : "+" + (items.length - 1)}
            </Label>
          )}
        </View>
        {!!item.text && <Label lines={2}>{item.text}</Label>}
        {counts && (
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="작업 진행"
            accessibilityValue={{ min: 0, now: counts.done, max: counts.total }}
            style={{ height: 4, borderRadius: 2, backgroundColor: c.border, overflow: "hidden" }}
          >
            <View style={{ height: 4, width: `${(100 * counts.done) / counts.total}%`, backgroundColor: c.accent }} />
          </View>
        )}
      </View>
    );
  };
  const head = line(items[0], true);
  if (!multi) return head;
  return (
    <View style={{ maxHeight: "38%" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="동시 작업 보기"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((x) => !x)}
      >
        {head}
      </Pressable>
      {expanded && <ScrollView>{items.slice(1).map((item) => line(item, false))}</ScrollView>}
    </View>
  );
}
