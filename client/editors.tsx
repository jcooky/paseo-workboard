import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import {
  cardSchema,
  layoutSchema,
  LAYOUT,
  initialSections,
  move,
  PREFIX,
  stages,
  titles,
  uniqueId,
  type Card,
  type Entry,
  type Section,
  type Stage,
  type Change,
} from "../shared/board";
import { Button, Field, grow, icons, Label, row, Top, useTheme } from "./ui";

type Controls = {
  back: () => void;
  save: (patch: Change) => Promise<boolean>;
  pending: boolean;
  entries: Entry[];
  sections: Section[];
};
export type Draft = { section: Section; entry?: Entry; source?: { id: string; title: string } };
export function Editor({ draft, back, save, pending, entries, sections }: Controls & { draft: Draft }) {
  const { colors: c } = useTheme();
  const { section, entry, source } = draft;
  const [card, set] = useState<Card>(
    () =>
      entry?.card ?? {
        section: section.id,
        title: source?.title.trim().slice(0, 180) ?? "",
        agentId: source?.id ?? "",
        body: "",
        url: "",
        stage: "inbox",
      },
  );
  const { title } = card;
  const [remove, confirm] = useState(false);
  const [error, fail] = useState("");
  const research = section.kind === "research";
  const stale =
    (entry && JSON.stringify(entries.find((e) => e.key === entry.key)?.card) !== JSON.stringify(entry.card)) ||
    !sections.some((s) => s.id === card.section && s.kind === section.kind);
  async function submit(deleting = false) {
    const parsed = cardSchema.safeParse(card);
    if (!deleting && !parsed.success) {
      fail(parsed.error.issues[0].message);
      return;
    }
    if (stale || pending) return;
    if (await save({ [entry?.key ?? PREFIX + uniqueId()]: deleting ? null : parsed.data! })) back();
  }
  return (
    <>
      <Top title={(entry ? "Edit item in " : "Add item to ") + section.title} back={back}>
        <Button text="Save" active disabled={!!stale || pending || !title.trim()} action={() => void submit()} />
      </Top>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, padding: 12 }}>
        <Field
          autoFocus
          placeholder={section.kind === "todo" ? "Task" : "Title"}
          value={title}
          maxLength={180}
          onChangeText={(title) => set({ ...card, title })}
          onSubmitEditing={() => {
            if (title.trim() && section.kind === "todo") void submit();
          }}
        />
        {research && (
          <View style={{ ...row, flexWrap: "wrap" }}>
            {(Object.keys(stages) as Stage[]).map((stage) => (
              <Button
                key={stage}
                active={card.stage === stage}
                text={stages[stage]}
                action={() => set({ ...card, stage })}
              />
            ))}
          </View>
        )}
        <Field
          placeholder={research ? "Key findings and next steps" : "Notes"}
          multiline
          value={card.body}
          maxLength={4000}
          onChangeText={(body) => set({ ...card, body })}
        />
        <Field
          placeholder="Reference link (https://…)"
          autoCorrect={false}
          autoCapitalize="none"
          keyboardType="url"
          maxLength={2000}
          value={card.url}
          onChangeText={(url) => {
            fail("");
            set({ ...card, url });
          }}
        />
        {!!card.agentId && (
          <View style={row}>
            <Label small style={grow}>
              Original chat linked
            </Label>
            <Button text="Unlink" action={() => set({ ...card, agentId: "" })} />
          </View>
        )}
        {sections.filter((s) => s.kind === section.kind && !s.hidden).length > 1 && (
          <>
            <Label muted small>
              Save to section
            </Label>
            <View style={{ ...row, flexWrap: "wrap" }}>
              {sections
                .filter((s) => s.kind === section.kind && !s.hidden)
                .map((s) => (
                  <Button
                    key={s.id}
                    text={s.title}
                    active={card.section === s.id}
                    action={() => set({ ...card, section: s.id })}
                  />
                ))}
            </View>
          </>
        )}
        {(stale || !!error) && (
          <Label style={{ color: c.statusDanger }}>
            {stale ? "This item changed elsewhere. Return to the board and reopen it." : error}
          </Label>
        )}
        {entry && (
          <View style={{ ...row, justifyContent: "flex-end" }}>
            {remove ? (
              <>
                <Button text="Cancel" action={() => confirm(false)} />
                <Button danger text="Confirm deletion" disabled={pending || !!stale} action={() => void submit(true)} />
              </>
            ) : (
              <Button danger icon="Trash2" text="Delete" action={() => confirm(true)} />
            )}
          </View>
        )}
      </ScrollView>
    </>
  );
}

export function Customize({ entries, sections, back, pending, save }: Controls) {
  const { colors: c } = useTheme();
  const [original] = useState(sections);
  const [items, set] = useState(sections);
  const stale = JSON.stringify(original) !== JSON.stringify(sections);
  function update(item: Section, patch: Partial<Section>) {
    set(items.map((s) => (s.id === item.id ? { ...item, ...patch } : s)));
  }
  function add(kind: "research" | "todo" | "note") {
    set([
      ...items,
      {
        id: uniqueId(),
        kind,
        title: titles[kind] + " " + (items.filter((s) => s.kind === kind).length + 1),
        hidden: false,
      },
    ]);
  }
  const parsed = layoutSchema.safeParse(items);
  const valid =
    parsed.success &&
    !stale &&
    items.some((s) => !s.hidden) &&
    entries.every((entry) => items.some((s) => s.id === entry.card.section));
  return (
    <>
      <Top title="Customize board" back={back}>
        <Button
          text="Save"
          active
          disabled={!valid || pending}
          action={async () => {
            if (valid && (await save({ [LAYOUT]: parsed.data! }))) back();
          }}
        />
      </Top>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12, gap: 10 }}>
        <Label small muted>
          Rename or reorder sections. Hidden sections keep their items.
        </Label>
        {items.map((s, i) => (
          <View key={s.id} style={{ borderBottomWidth: 1, borderColor: c.border, paddingBottom: 6, gap: 4 }}>
            <View style={row}>
              <Icon name={icons[s.kind]} size={16} color={c.foregroundMuted} />
              <Field
                style={grow}
                placeholder={titles[s.kind]}
                accessibilityLabel={"Name of " + s.title}
                maxLength={40}
                value={s.title}
                onChangeText={(title) => update(s, { title })}
              />
            </View>
            <View style={row}>
              <Button
                text={s.hidden ? "Hidden" : "Visible"}
                name={(s.hidden ? "Show " : "Hide ") + s.title}
                icon={s.hidden ? "EyeOff" : "Eye"}
                action={() => update(s, { hidden: !s.hidden })}
              />
              <View style={grow} />
              {!initialSections.some((base) => base.id === s.id) && !entries.some((e) => e.card.section === s.id) && (
                <Button
                  name={"Remove " + s.title}
                  icon="Trash2"
                  danger
                  action={() => set(items.filter((item) => item.id !== s.id))}
                />
              )}
              <Button
                name={"Move " + s.title + " up"}
                icon="ArrowUp"
                disabled={i === 0}
                action={() => set(move(items, i, -1))}
              />
              <Button
                name={"Move " + s.title + " down"}
                icon="ArrowDown"
                disabled={i === items.length - 1}
                action={() => set(move(items, i, 1))}
              />
            </View>
          </View>
        ))}
        <Label small muted>
          Add section
        </Label>
        <View style={{ ...row, flexWrap: "wrap" }}>
          {(["research", "todo", "note"] as const).map((kind) => (
            <Button
              key={kind}
              text={titles[kind]}
              icon="Plus"
              name={"Add section for " + titles[kind]}
              action={() => add(kind)}
            />
          ))}
        </View>
        {!valid && (
          <Label small style={{ color: c.statusDanger }}>
            {stale
              ? "The layout changed. Reopen the editor."
              : "Check section names and visibility. Empty a section before removing it."}
          </Label>
        )}
      </ScrollView>
    </>
  );
}
