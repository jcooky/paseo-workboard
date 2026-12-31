import type { PluginTheme } from "@getpaseo/plugin";
import { HtmlFrame, type HtmlFrameHandle } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { z } from "zod";
import { type Signal, slug } from "../shared/protocol";
import { kitSource, reactSource, tailwindSource } from "./runtime.generated";
import { Label, useTheme } from "./ui";

const script = (s: string) => "<script>" + s.replace(/<\/script/gi, "<\\/script") + "\n</script>";
// The page is user content. Accept only these two messages from it.
const frameEvent = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("workboard.ready") }),
  z.object({ kind: z.literal("workboard.experiment"), id: slug }),
]);
function frameDocument(source: string, c: PluginTheme["colors"], detail = false) {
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
    ";color:var(--paseo-fg);background:var(--paseo-bg);font:14px/1.55 system-ui,sans-serif}body{margin:0;overflow-wrap:anywhere}*{box-sizing:border-box}a{color:var(--paseo-accent)}" +
    ":root{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--paseo-muted) 50%,transparent) transparent}" +
    kitSource +
    "@layer base{button,input,select{font:inherit}}</style>";
  const bridge = script(`(()=>{
 document.documentElement.dataset.workboardView="${detail ? "detail" : "summary"}";
 let data=Object.create(null);
 const listeners=new Set();
 window.workboard={get data(){return data},watch(fn){listeners.add(fn);fn(data);return ()=>listeners.delete(fn)}};
 const row=e=>e.target?.closest?.("[data-workboard-experiment]");
 const openExperiment=e=>{
  const el=row(e);
  if(!e.isTrusted||!el||e.defaultPrevented||el.matches(":disabled,[aria-disabled=true]"))return;
  e.preventDefault();
  window.parent.postMessage({kind:"workboard.experiment",id:el.dataset.workboardExperiment},"*");
 };
 document.addEventListener("click",openExperiment);
 document.addEventListener("keydown",e=>{
  const el=row(e);
  if(el===e.target&&el.matches('[role="button"]:not(button)')&&!e.repeat&&!e.defaultPrevented&&(e.key==="Enter"||e.key===" ")){
   openExperiment(e);
  }
 });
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

export function Page({
  source,
  detail = false,
  data,
  onExperiment,
}: {
  source: string;
  detail?: boolean;
  data: Signal[];
  onExperiment?: (id: string) => void;
}) {
  const { colors } = useTheme();
  const frame = useRef<HtmlFrameHandle>(null);
  const [failure, setFailure] = useState<{ html: string; message: string }>();
  const html = useMemo(() => frameDocument(source, colors, detail), [source, colors, detail]);
  const send = () => frame.current?.postMessage({ kind: "workboard.data", items: data });
  useEffect(send, [data]);
  // An error belongs to the page that raised it.
  const error = failure?.html === html ? failure.message : "";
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
          const event = frameEvent.safeParse(message).data;
          if (event?.kind === "workboard.ready") send();
          if (event?.kind === "workboard.experiment") onExperiment?.(event.id);
        }}
        onError={({ message }) => setFailure({ html, message })}
      />
    </View>
  );
}
