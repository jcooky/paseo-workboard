// Plain DOM elements in place of React Native, so that jsdom can render the client.
import type { CSSProperties, ReactNode } from "react";

type Props = {
  children?: ReactNode;
  style?: unknown;
  accessibilityLabel?: string;
  disabled?: boolean;
  onPress?: () => void;
};
const css = (style: unknown): CSSProperties => {
  const value = typeof style === "function" ? style({ pressed: false }) : style;
  return { display: (Array.isArray(value) ? Object.assign({}, ...value) : value)?.display };
};
export const Platform = { OS: "web" };
export const View = ({ children, style, accessibilityLabel }: Props) => (
  <div style={css(style)} aria-label={accessibilityLabel}>
    {children}
  </div>
);
export const ScrollView = View;
export const Text = ({ children }: Props) => <span>{children}</span>;
export const Pressable = ({ children, style, accessibilityLabel, disabled, onPress }: Props) => (
  <button type="button" style={css(style)} aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>
    {children}
  </button>
);
export const TextInput = ({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
}) => <textarea value={value} aria-label={placeholder} onChange={(e) => onChangeText(e.target.value)} />;
