import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { errorText } from "../shared/error";
import { buildLabel, type Draft, type Stamp } from "../shared/protocol";
import type { Call } from "./api";
import { Button, Hint, Label, Source, Top, useTheme } from "./ui";

const stamp = (value: string) => new Date(value).toLocaleString("en-US");

export function Revisions({
  call,
  back,
  head,
  refresh,
  boardKey,
}: {
  boardKey: string;
  call: Call;
  back: () => void;
  head: number;
  refresh: () => Promise<void>;
}) {
  const { colors: c } = useTheme();
  const [before, setBefore] = useState<number>();
  const [choice, setChoice] = useState<Stamp | Draft>();
  const [confirming, setConfirming] = useState(false);
  const list = useQuery({
    queryKey: ["history", boardKey, head, before],
    queryFn: () => call({ op: "history", before, limit: 20 }),
    staleTime: 0,
  });
  const detail = useQuery({
    queryKey: ["compare", boardKey, head, choice],
    enabled: !!choice,
    queryFn: async () => {
      if (!choice) return null;
      if ("id" in choice) {
        const { html, changes } = await call({ op: "read", draft: choice.id });
        const { diff } = await call({ op: "diff", from: choice.base, to: head });
        return { html, changes, diff };
      }
      const { html } = await call({ op: "read", version: choice.version });
      const from = choice.version === head ? choice.parent : choice.version;
      const { diff } = await call({ op: "diff", from, to: head });
      return { html, changes: undefined, diff };
    },
  });
  const restore = useMutation({
    mutationFn: async (v: number) => {
      const result = await call({ op: "restore", base: head, version: v, reason: "Restore from history" });
      await refresh();
      if (result.conflict) throw Error(result.conflict);
      back();
    },
  });
  const rows = list.data?.versions ?? [];
  return (
    <>
      <Top
        title={choice ? "Compare changes" : "Revision history / " + buildLabel}
        back={
          choice
            ? () => {
                setChoice(undefined);
                setConfirming(false);
                restore.reset();
              }
            : back
        }
      />
      <ScrollView contentContainerStyle={{ gap: 10, padding: 12 }}>
        {(list.error || detail.error || restore.error) && (
          <Hint text={errorText(list.error || detail.error || restore.error)} />
        )}
        {choice ? (
          <>
            <Label strong>{choice.reason}</Label>
            <Label muted small>
              {choice.author} / {stamp(choice.at)}
            </Label>
            {"id" in choice ? (
              <Hint text={choice.cause + " / Draft " + choice.id} />
            ) : (
              choice.version !== head && (
                <Button
                  icon="History"
                  text={confirming ? "Confirm restore as a new revision" : "Restore revision #" + choice.version}
                  disabled={restore.isPending}
                  action={() => (confirming ? restore.mutate(choice.version) : setConfirming(true))}
                />
              )
            )}
            {detail.data && (
              <>
                <Label strong>
                  {"id" in choice
                    ? "Changes since you started editing"
                    : choice.version === head
                      ? "Changes since the previous revision"
                      : "Differences from the current revision"}
                </Label>
                <Source text={detail.data.diff} />
                <Label strong>{"id" in choice ? "Unsaved draft" : "Original HTML"}</Label>
                {detail.data.changes ? (
                  detail.data.changes.map((change) => (
                    <View key={change.target} style={{ gap: 6 }}>
                      <Label small muted>
                        #{change.target}
                      </Label>
                      <Source text={change.html} />
                    </View>
                  ))
                ) : (
                  <Source text={detail.data.html ?? ""} />
                )}
              </>
            )}
          </>
        ) : (
          <>
            {!before &&
              list.data?.drafts.map((d) => (
                <Pressable
                  key={d.id}
                  onPress={() => setChoice(d)}
                  accessibilityRole="button"
                  style={{ backgroundColor: c.surface1, padding: 9, borderRadius: 8 }}
                >
                  <Label strong>
                    Conflict draft {d.id} / {d.target ? "#" + d.target : "Full page"}
                  </Label>
                  <Label small muted>
                    {d.cause}
                  </Label>
                </Pressable>
              ))}
            {rows.map((v) => (
              <Pressable
                key={v.version}
                onPress={() => setChoice(v)}
                accessibilityRole="button"
                style={{ borderBottomWidth: 1, borderColor: c.border, gap: 4, paddingVertical: 8 }}
              >
                <Label strong>
                  Revision #{v.version} {v.target ? "#" + v.target : "Full page"} {v.reason}
                </Label>
                <Label small muted>
                  {v.author}
                </Label>
                <Label small muted>
                  {stamp(v.at)}
                  {v.base !== v.parent ? " / Merged from #" + v.base : ""}
                </Label>
              </Pressable>
            ))}
            {!rows.length && !list.isPending && <Label muted>No saved revisions.</Label>}
            {rows.length > 0 && rows[rows.length - 1].version > 1 && (
              <Button text="Older revisions" action={() => setBefore(rows[rows.length - 1].version)} />
            )}
            {!!before && <Button text="Latest revisions" action={() => setBefore(undefined)} />}
          </>
        )}
      </ScrollView>
    </>
  );
}
