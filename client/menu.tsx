import { ScrollView, View } from "react-native";
import { buildLabel } from "../shared/protocol";
import { Button, Label, Top, useTheme } from "./ui";

export function Menu({
  head,
  ready,
  back,
  edit,
  regions,
  history,
  project,
  summary,
}: {
  head: number;
  ready: boolean;
  back: () => void;
  edit: () => void;
  regions: () => void;
  history: () => void;
  project: () => void;
  summary: () => void;
}) {
  const { colors: c } = useTheme();
  const item = { justifyContent: "flex-start", minHeight: 40, backgroundColor: c.surface0 } as const;
  return (
    <>
      <Top title="Manage board" back={back} />
      <ScrollView contentContainerStyle={{ padding: 10, gap: 3 }}>
        <Button style={item} icon="Code" text="Edit HTML" disabled={!ready} action={edit} />
        <Button style={item} icon="Scan" text="Editable regions" disabled={!ready || !head} action={regions} />
        <Button
          style={item}
          icon="History"
          name="Revision history"
          text={"Revision history" + (head ? " #" + head : "")}
          action={history}
        />
        <Button style={item} icon="GitBranch" text="Project files" action={project} />
        <View style={{ height: 1, backgroundColor: c.border, marginVertical: 6 }} />
        {!!head && <Button style={item} icon="ListChecks" text="Automatic summary" action={summary} />}
        <Label small muted style={{ padding: 10 }}>
          Workboard {buildLabel}
        </Label>
      </ScrollView>
    </>
  );
}
