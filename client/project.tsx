import { useState } from "react";
import { ScrollView } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { errorText } from "../shared/error";
import type { Call } from "./api";
import { Button, Hint, Label, Top } from "./ui";

export function ProjectFiles({
  call,
  back,
  refresh,
  boardKey,
}: {
  call: Call;
  back: () => void;
  refresh: () => Promise<void>;
  boardKey: string;
}) {
  const [history, setHistory] = useState(false);
  const [choice, setChoice] = useState<"export" | "import">();
  const info = useQuery({
    queryKey: ["project", boardKey],
    queryFn: () => call({ op: "project", action: "status" }),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const save = useMutation({
    mutationFn: async (action: "export" | "import") => {
      const response = await call({
        op: "project",
        action,
        base: info.data?.version,
        token: info.data?.token,
        history,
      });
      if (response.conflict !== undefined) throw Error(response.conflict);
      await refresh();
      await info.refetch();
      return response;
    },
    onSettled: () => setChoice(undefined),
  });
  return (
    <>
      <Top title="Project files" back={back} />
      <ScrollView contentContainerStyle={{ gap: 12, padding: 14 }}>
        <Label strong>.paseo-workboard/board.html</Label>
        <Label muted>Files are saved in the selected workspace. Review them before committing to Git.</Label>
        {(info.error || save.error) && <Hint text={errorText(info.error || save.error)} />}
        {info.data && (
          <>
            <Label small>
              Revision #{info.data.version} / {info.data.file ? "File exists" : "No file"}
            </Label>
            <Button
              icon={history ? "SquareCheck" : "Square"}
              text="Include HTML history"
              action={() => {
                setHistory(!history);
                setChoice(undefined);
              }}
              disabled={save.isPending}
            />
            {history && (
              <Hint text="history.jsonl includes previous content and author IDs. Only an empty board can import full history." />
            )}
            <Label small muted>
              Exports exclude chats, experiments, live data and conflict drafts.
              Scripts in imported HTML run in an isolated frame.
            </Label>
            {choice ? (
              <>
                <Hint
                  text={
                    choice === "import"
                      ? "Only import HTML you trust. Import it into this board?"
                      : info.data.file
                        ? "Replace existing project files?"
                        : "Write files to the project?"
                  }
                />
                <Button text="Confirm" active action={() => save.mutate(choice)} disabled={save.isPending} />
                <Button text="Cancel" action={() => setChoice(undefined)} disabled={save.isPending} />
              </>
            ) : (
              <>
                <Button
                  text="Export"
                  icon="Upload"
                  active
                  action={() => setChoice("export")}
                  disabled={!info.data.version}
                />
                <Button text="Import" icon="Download" action={() => setChoice("import")} disabled={!info.data.file} />
              </>
            )}
          </>
        )}
        <Button
          text="Refresh file status"
          action={() => {
            setChoice(undefined);
            save.reset();
            void info.refetch();
          }}
          disabled={save.isPending}
        />
        {!!save.data && <Label>{save.data.summary}</Label>}
      </ScrollView>
    </>
  );
}
