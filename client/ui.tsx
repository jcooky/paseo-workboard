import { type AgentRef, type PluginSidebarViewProps, useAgent } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { createContext, type ReactNode, useContext } from "react";
import { Pressable, Text, TextInput, type TextInputProps, type TextStyle, View, type ViewStyle } from "react-native";

type Theme = PluginSidebarViewProps["theme"];
export const ThemeContext = createContext<Theme | null>(null);
export function useTheme() {
  return useContext(ThemeContext)!;
}
export const row = { flexDirection: "row", alignItems: "center", gap: 6 } as const;
export const grow = { flex: 1, minWidth: 0 };

export function Label({
  children,
  muted,
  lines,
  style,
  strong,
  small,
}: {
  children: ReactNode;
  muted?: boolean;
  lines?: number;
  style?: TextStyle;
  strong?: boolean;
  small?: boolean;
}) {
  const { colors: c, fontSize } = useTheme();
  const size = small ? (fontSize?.sm ?? 12) - 1 : (fontSize?.base ?? 14) - 1;
  return (
    <Text
      numberOfLines={lines}
      style={{
        fontSize: size,
        lineHeight: Math.round(size * 1.46),
        fontWeight: strong ? "600" : "400",
        color: muted ? c.foregroundMuted : c.foreground,
        ...style,
      }}
    >
      {children}
    </Text>
  );
}

export function Button({
  name,
  icon,
  text,
  action,
  active,
  disabled,
  style,
}: {
  name?: string;
  icon?: string;
  text?: string;
  action: () => void;
  active?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const { colors: c } = useTheme();
  const color = active ? c.accentForeground : c.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name ?? text}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={action}
      hitSlop={2}
      style={({ pressed }) => ({
        ...row,
        gap: 4,
        justifyContent: "center",
        minHeight: 30,
        minWidth: 30,
        paddingHorizontal: text ? 9 : 4,
        borderRadius: 7,
        opacity: disabled ? 0.34 : pressed ? 0.65 : 1,
        backgroundColor: active ? c.accent : text || pressed ? c.surface2 : undefined,
        ...style,
      })}
    >
      {icon && <Icon name={icon} size={16} color={color} />}
      {text && (
        <Label lines={1} small strong style={{ color, flexShrink: 1 }}>
          {text}
        </Label>
      )}
    </Pressable>
  );
}

export function Field(props: TextInputProps) {
  const { colors: c, fontSize } = useTheme();
  return (
    <TextInput
      placeholderTextColor={c.foregroundMuted}
      selectionColor={c.accent}
      accessibilityLabel={props.placeholder}
      {...props}
      style={[
        {
          color: c.foreground,
          borderColor: c.border,
          backgroundColor: c.surface1,
          borderWidth: 1,
          borderRadius: 8,
          paddingVertical: 8,
          paddingHorizontal: 10,
          fontSize: (fontSize?.base ?? 14) - 1,
          minWidth: 0,
          minHeight: props.multiline ? 100 : 36,
          textAlignVertical: props.multiline ? "top" : "center",
        },
        props.style,
      ]}
    />
  );
}

export function Top({
  title,
  back,
  backLabel,
  children,
}: {
  title: string;
  back: () => void;
  backLabel?: string;
  children?: ReactNode;
}) {
  const { colors: c } = useTheme();
  return (
    <View style={{ ...row, padding: 8, borderBottomWidth: 1, borderColor: c.border }}>
      <Button icon="ArrowLeft" name={backLabel ?? "Back to board"} action={back} />
      <Label strong lines={1} style={grow}>
        {title}
      </Label>
      {children}
    </View>
  );
}

export function Source({ text }: { text: string }) {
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

export function Hint({ text }: { text: string }) {
  const { colors: c } = useTheme();
  return (
    <Label small style={{ color: c.statusWarning, padding: 9 }}>
      {text}
    </Label>
  );
}

export function AgentName({ agent }: { agent: AgentRef }) {
  const name = useAgent(agent, (a) => a.title || a.provider);
  return (
    <Label small muted lines={1} style={grow}>
      {name || "Chat"}
    </Label>
  );
}

export const when = (at: string) =>
  new Date(at).toLocaleString("en-US", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
