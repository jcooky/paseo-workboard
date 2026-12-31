import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { errorText } from "../shared/error";
import type { BoardPage, EditConflict, Signal } from "../shared/protocol";
import type { Call } from "./api";
import { Page } from "./frame";
import { Button, Field, Hint, Label, Source, Top } from "./ui";

/** An edit of the full page, or of one region when `target` is set, starting from revision `base`. */
export type Edit = { target: string; html: string; base: number };

export function Editor({
  edit,
  latest,
  live,
  call,
  back,
  refresh,
  restart,
}: {
  edit: Edit;
  latest?: BoardPage;
  live: Signal[];
  call: Call;
  back: () => void;
  refresh: () => Promise<void>;
  restart: (page: BoardPage) => void;
}) {
  const { target, base } = edit;
  const [html, setHtml] = useState(edit.html);
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState(false);
  const [conflict, setConflict] = useState<EditConflict>();
  const save = useMutation({
    mutationFn: async () => {
      const change = { base, html, reason: reason.trim() || "Edit HTML" };
      const result = await call(target ? { op: "patch", target, ...change } : { op: "write", ...change });
      if (result.conflict === undefined) return back();
      setConflict(result);
      await refresh();
    },
  });
  return (
    <>
      <Top title={(target ? "#" + target : "Edit") + " #" + base} back={back}>
        <Button
          icon={preview ? "Code" : "Eye"}
          name={preview ? "Source" : "Preview"}
          action={() => setPreview(!preview)}
        />
        <Button
          active
          text="Save"
          disabled={save.isPending || (!target && !html.trim()) || !!conflict}
          action={() => save.mutate()}
        />
      </Top>
      {save.error && <Hint text={errorText(save.error)} />}
      {conflict && (
        <ScrollView style={{ maxHeight: 240 }} contentContainerStyle={{ gap: 6, padding: 8 }}>
          <Hint text={conflict.conflict + " " + conflict.advice} />
          <Source text={conflict.diff} />
          <Button
            text="Keep draft and open latest"
            disabled={!latest || latest.version === base}
            action={() => latest && restart(latest)}
          />
        </ScrollView>
      )}
      {preview ? (
        <Page source={html} data={live} />
      ) : (
        <View style={{ flex: 1, padding: 8, gap: 8 }}>
          {!!target && (
            <Label small muted>
              Only the HTML inside #{target} can be edited here. The preview shows this region alone.
            </Label>
          )}
          <Field placeholder="Reason for change" maxLength={240} value={reason} onChangeText={setReason} />
          <Field
            placeholder="HTML"
            value={html}
            onChangeText={setHtml}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
            style={{ flex: 1, fontFamily: "monospace", fontSize: 13 }}
          />
        </View>
      )}
    </>
  );
}
