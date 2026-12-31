import { copyText } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { errorText } from "../shared/error";
import type { BoardPage } from "../shared/protocol";
import type { Call } from "./api";
import { Button, grow, Label, row, Top } from "./ui";

const request = (id: string) =>
  `Please help with #${id} on Workboard. Read the latest document and edit related regions as needed. ` +
  "Use workboard_patch for one change or workboard_patch_many for related HTML, CSS and JS edits. " +
  "If changes conflict, preserve both contributions and suggest separate IDs where useful.";

export function Regions({
  page,
  call,
  back,
  edit,
}: {
  page?: BoardPage;
  call: Call;
  back: () => void;
  edit: (target: string, html: string, base: number) => void;
}) {
  const [notice, setNotice] = useState("");
  const report = (work: () => Promise<void>) => () => {
    work().catch((e) => setNotice(errorText(e)));
  };
  const copy = async (id: string) => {
    await copyText(request(id));
    setNotice("Copied the request for #" + id + ".");
  };
  const open = async (id: string) => {
    const region = await call({ op: "read", target: id, version: page?.version });
    edit(id, region.html, region.version);
  };
  return (
    <>
      <Top title="Editable regions" back={back} />
      <ScrollView contentContainerStyle={{ gap: 12, padding: 12 }}>
        <Label small muted>
          IDs help coordinate edits. Anyone can contribute to any region. Give each HTML element, style block and script
          its own ID to edit them together.
        </Label>
        {!page?.ids.length && <Label>Add unique IDs and explicit closing tags to the HTML.</Label>}
        {page?.ids.map((id) => (
          <View key={id} style={{ ...row, flexWrap: "wrap" }}>
            <Label strong style={grow}>
              #{id}
            </Label>
            <Button icon="Copy" text="Copy request" name={"Copy request for #" + id} action={report(() => copy(id))} />
            <Button icon="Code" name={"Edit #" + id} action={report(() => open(id))} />
          </View>
        ))}
        {!!notice && <Label small>{notice}</Label>}
      </ScrollView>
    </>
  );
}
