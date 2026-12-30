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
      <Top title={section.title + (entry ? " 편집" : " 추가")} back={back}>
        <Button text="저장" active disabled={!!stale || pending || !title.trim()} action={() => void submit()} />
      </Top>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, padding: 12 }}>
        <Field
          autoFocus
          placeholder={section.kind === "todo" ? "할 일" : "제목"}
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
          placeholder={research ? "핵심 내용과 다음에 확인할 점" : "상세 메모"}
          multiline
          value={card.body}
          maxLength={4000}
          onChangeText={(body) => set({ ...card, body })}
        />
        <Field
          placeholder="참고 링크 (https://…)"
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
              원본 대화 연결됨
            </Label>
            <Button text="연결 해제" action={() => set({ ...card, agentId: "" })} />
          </View>
        )}
        {sections.filter((s) => s.kind === section.kind && !s.hidden).length > 1 && (
          <>
            <Label muted small>
              저장할 섹션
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
            {stale ? "다른 곳에서 변경됐습니다. 보드로 돌아가 다시 열어 주세요." : error}
          </Label>
        )}
        {entry && (
          <View style={{ ...row, justifyContent: "flex-end" }}>
            {remove ? (
              <>
                <Button text="취소" action={() => confirm(false)} />
                <Button danger text="삭제 확인" disabled={pending || !!stale} action={() => void submit(true)} />
              </>
            ) : (
              <Button danger icon="Trash2" text="삭제" action={() => confirm(true)} />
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
      <Top title="보드 구성" back={back}>
        <Button
          text="저장"
          active
          disabled={!valid || pending}
          action={async () => {
            if (valid && (await save({ [LAYOUT]: parsed.data! }))) back();
          }}
        />
      </Top>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12, gap: 10 }}>
        <Label small muted>
          섹션 이름과 순서를 바꾸세요. 섹션을 숨겨도 항목은 유지됩니다.
        </Label>
        {items.map((s, i) => (
          <View key={s.id} style={{ borderBottomWidth: 1, borderColor: c.border, paddingBottom: 6, gap: 4 }}>
            <View style={row}>
              <Icon name={icons[s.kind]} size={16} color={c.foregroundMuted} />
              <Field
                style={grow}
                placeholder={titles[s.kind]}
                accessibilityLabel={s.title + " 이름"}
                maxLength={40}
                value={s.title}
                onChangeText={(title) => update(s, { title })}
              />
            </View>
            <View style={row}>
              <Button
                text={s.hidden ? "숨김" : "표시"}
                name={s.title + (s.hidden ? " 표시" : " 숨기기")}
                icon={s.hidden ? "EyeOff" : "Eye"}
                action={() => update(s, { hidden: !s.hidden })}
              />
              <View style={grow} />
              {!initialSections.some((base) => base.id === s.id) && !entries.some((e) => e.card.section === s.id) && (
                <Button
                  name={s.title + " 제거"}
                  icon="Trash2"
                  danger
                  action={() => set(items.filter((item) => item.id !== s.id))}
                />
              )}
              <Button
                name={s.title + " 위로"}
                icon="ArrowUp"
                disabled={i === 0}
                action={() => set(move(items, i, -1))}
              />
              <Button
                name={s.title + " 아래로"}
                icon="ArrowDown"
                disabled={i === items.length - 1}
                action={() => set(move(items, i, 1))}
              />
            </View>
          </View>
        ))}
        <Label small muted>
          섹션 추가
        </Label>
        <View style={{ ...row, flexWrap: "wrap" }}>
          {(["research", "todo", "note"] as const).map((kind) => (
            <Button
              key={kind}
              text={titles[kind]}
              icon="Plus"
              name={titles[kind] + " 섹션 추가"}
              action={() => add(kind)}
            />
          ))}
        </View>
        {!valid && (
          <Label small style={{ color: c.statusDanger }}>
            {stale
              ? "구성이 변경됐습니다. 다시 열어 주세요."
              : "섹션 이름과 표시 여부를 확인하세요. 항목이 있는 섹션은 지울 수 없습니다."}
          </Label>
        )}
      </ScrollView>
    </>
  );
}
