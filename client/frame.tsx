import { useEffect, useMemo, useRef, useState } from "react";
import { HtmlFrame, type HtmlFrameHandle } from "@getpaseo/plugin/client/ui";
import { View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import type { Signal } from "../shared/protocol";
import { Label, useTheme } from "./ui";
import { reactSource, tailwindSource } from "./runtime.generated";

const script = (s: string) => "<script>" + s.replace(/<\/script/gi, "<\\/script") + "\n</script>";
export function frameDocument(source: string, c: PluginTheme["colors"]) {
  const theme: Record<string, string> = {
    bg: c.surface0,
    fg: c.foreground,
    surface: c.surface1,
    muted: c.foregroundMuted,
    border: c.border,
    accent: c.accent,
    "accent-fg": c.accentForeground,
    success: c.statusSuccess,
    warning: c.statusWarning,
    danger: c.statusDanger,
  };
  const vars = Object.entries(theme)
    .map(([name, value]) => "--paseo-" + name + ":" + value.replace(/[;<>{}]/g, ""))
    .join(";");
  const base =
    "<style>:root{" +
    vars +
    ";color:var(--paseo-fg);background:var(--paseo-bg);font:14px/1.55 system-ui,sans-serif}body{margin:0;overflow-wrap:anywhere}*{box-sizing:border-box}button,input,select{font:inherit}a{color:var(--paseo-accent)}</style>";
  const bridge = script(`(()=>{
 let data=Object.create(null);
 const listeners=new Set();
 window.workboard={get data(){return data},watch(fn){listeners.add(fn);fn(data);return ()=>listeners.delete(fn)}};
 window.addEventListener("message",e=>{
  if(e.data?.kind!=="workboard.data"||!Array.isArray(e.data.items))return;
  data=Object.create(null);
  for(const x of e.data.items)data[x.channel]=x;
  for(const update of listeners){try{update(data)}catch(error){console.error(error)}}
 });
 window.parent.postMessage({kind:"workboard.ready"},"*");
 })();`);
  const libraries =
    (source.includes("<!-- workboard:react -->") ? script(reactSource) : "") +
    (source.includes("<!-- workboard:tailwind -->") ? script(tailwindSource) : "");
  return base + bridge + libraries + source;
}

export function Page({ source, data }: { source: string; data: Signal[] }) {
  const { colors } = useTheme();
  const frame = useRef<HtmlFrameHandle>(null);
  const [error, setError] = useState("");
  const html = useMemo(() => frameDocument(source, colors), [source, colors]);
  const send = () => frame.current?.postMessage({ kind: "workboard.data", items: data });
  useEffect(send, [data]);
  useEffect(() => setError(""), [html]);
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      {!!error && (
        <Label small lines={3} style={{ padding: 8, color: colors.statusDanger }}>
          {error}
        </Label>
      )}
      <HtmlFrame
        ref={frame}
        html={html}
        fill
        scrollEnabled
        onLoad={send}
        onMessage={(message) => {
          if ((message as { kind?: string } | null)?.kind === "workboard.ready") send();
        }}
        onError={(e) => setError(e.message)}
      />
    </View>
  );
}
