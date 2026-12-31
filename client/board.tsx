import { useState, useRef } from "react";
import { Pressable, ScrollView, View } from "react-native";
import {
  useAgents,
  usePaseo,
  useWorkspace,
  useWorkspaceLayout,
  type AgentRef,
  type PluginSidebarViewProps,
  type PluginWorkspacePanelProps,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { editable, readBoard, type Change } from "../shared/board";
import { Button, Field, grow, Label, row, SectionBox, ThemeContext, Top, useTheme } from "./ui";
import { Chats, Workspaces } from "./history";
import { leaveDetails, showDetails, type DetailParams } from "./details";
import { Document } from "./document";
import { Plan } from "./tasks";
import { Cards } from "./cards";
import { Customize, Editor, type Draft } from "./editors";

type Screen = "home" | "customize" | "choose" | "workspaces" | { edit: Draft };
type Props = {
  reference: WorkspaceRef;
  active?: AgentRef;
  openAgent?: (ref: AgentRef) => void;
  switchWorkspace?: (ref: WorkspaceRef) => void;
  dismiss?: () => void;
  detail?: { view: DetailParams["view"]; back: () => void };
};
function LegacyBoard({ reference, openAgent, active, switchWorkspace }: Props) {
  const { colors: c, fontSize } = useTheme();
  const paseo = usePaseo();
  const workspace = useWorkspace(reference, (ws) => ({ title: ws.title || ws.name, metadata: ws.metadata }));
  const [screen, show] = useState<Screen>("home");
  const [selected, choose] = useState<AgentRef>();
  const [search, setSearch] = useState("");
  const [collapsed, fold] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, fail] = useState("");
  const busy = useRef(false);
  const where = (a: { workspace: WorkspaceRef; background: boolean }) =>
    a.workspace.key === reference.key && !a.background;
  const agents = useAgents({ where, orderBy: ["lastActivityAt", "desc"] });
  const matching = useAgents({
    where: (a) => where(a) && [a.title, a.provider].join(" ").toLowerCase().includes(search.toLowerCase().trim()),
    orderBy: ["lastActivityAt", "desc"],
  });
  const agent = agents.find((a) => a.key === selected?.key) ?? agents.find((a) => a.key === active?.key) ?? agents[0];
  function back() {
    show("home");
    fail("");
  }
  async function save(patch: Change) {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    fail("");
    try {
      await paseo.workspaces.ref(reference).setMetadata(patch);
      return true;
    } catch (e) {
      fail("Could not save. " + (e instanceof Error ? e.message : String(e)));
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  if (screen === "workspaces" && switchWorkspace)
    return (
      <Workspaces
        current={reference}
        back={back}
        select={(ref) => {
          back();
          switchWorkspace(ref);
        }}
      />
    );
  if (!workspace)
    return switchWorkspace ? <Workspaces select={switchWorkspace} /> : <Label muted>Loading workspace…</Label>;
  const { sections, entries, invalid, layoutValid } = readBoard(workspace.metadata);
  const research = sections.find((s) => s.kind === "research" && !s.hidden);
  const pin = research
    ? (a: AgentRef, title: string) => show({ edit: { section: research, source: { id: a.id, title } } })
    : undefined;
  const controls = { entries, sections, back, pending, save };
  const alert = !!error && (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Dismiss error"
      onPress={() => fail("")}
      style={{ padding: 10, backgroundColor: c.surface1 }}
    >
      <Label style={{ color: c.statusDanger }}>{error}</Label>
    </Pressable>
  );
  if (screen === "customize")
    return (
      <>
        {alert}
        <Customize {...controls} />
      </>
    );
  if (typeof screen === "object")
    return (
      <>
        {alert}
        <Editor draft={screen.edit} {...controls} />
      </>
    );
  if (screen === "choose")
    return (
      <>
        <Top title="Choose a chat for the plan" back={back} />
        <ScrollView contentContainerStyle={{ padding: 12 }}>
          <Chats
            agents={agents}
            active={agent}
            open={(ref) => {
              choose(ref);
              back();
            }}
          />
        </ScrollView>
      </>
    );
  function sourceChat(id: string) {
    const chat = agents.find((a) => a.id === id);
    if (!chat) fail("The original chat is unavailable in this workspace.");
    else if (openAgent) openAgent(chat);
    else fail("This view cannot open chat tabs.");
  }
  return (
    <>
      <View style={{ ...row, paddingHorizontal: 12, paddingVertical: 10 }}>
        <Pressable
          accessibilityRole={switchWorkspace ? "button" : "header"}
          disabled={!switchWorkspace}
          accessibilityLabel={switchWorkspace ? "Switch workspace" : workspace.title}
          style={{ ...row, ...grow, minHeight: 32 }}
          onPress={() => show("workspaces")}
        >
          <Label lines={1} strong style={{ flexShrink: 1, fontSize: fontSize?.lg ?? 16 }}>
            {workspace.title}
          </Label>
          {switchWorkspace && <Icon name="ChevronsUpDown" color={c.foregroundMuted} size={15} />}
        </Pressable>
        <Button icon="SlidersHorizontal" name="Customize board" disabled={!layoutValid} action={() => show("customize")} />
      </View>
      {alert}
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
      >
        {(!layoutValid || invalid > 0) && (
          <Label small style={{ color: c.statusWarning }}>
            Some settings or items could not be read. Their original values were preserved.
          </Label>
        )}
        {sections
          .filter((s) => !s.hidden)
          .map((section) => {
            const items = entries.filter((entry) => entry.card.section === section.id);
            const closed = collapsed.includes(section.id);
            const isHistory = section.kind === "history";
            return (
              <SectionBox
                key={section.id}
                section={section}
                collapsed={closed}
                fold={() => fold(closed ? collapsed.filter((id) => id !== section.id) : [...collapsed, section.id])}
                count={isHistory ? agents.length : editable(section) ? items.length : undefined}
                add={
                  editable(section)
                    ? () => {
                        fold(collapsed.filter((id) => id !== section.id));
                        show({ edit: { section } });
                      }
                    : undefined
                }
              >
                {isHistory ? (
                  <View style={{ gap: 4 }}>
                    {(agents.length > 3 || !!search) && (
                      <Field placeholder="Search by chat title or provider" value={search} onChangeText={setSearch} />
                    )}
                    <Chats agents={matching} active={active} open={(chat) => sourceChat(chat.id)} pin={pin} />
                  </View>
                ) : section.kind === "plan" ? (
                  agent ? (
                    <Plan key={agent.key} agent={agent} choose={() => show("choose")} />
                  ) : (
                    <Label muted small>
                      Start a chat to see its plan.
                    </Label>
                  )
                ) : (
                  <Cards
                    entries={items}
                    section={section}
                    edit={(entry) => show({ edit: { entry, section } })}
                    save={save}
                    pending={pending}
                    open={sourceChat}
                  />
                )}
              </SectionBox>
            );
          })}
      </ScrollView>
    </>
  );
}

function Board(props: Props) {
  const layout = useWorkspaceLayout(props.reference.id);
  const [switching, setSwitch] = useState(false);
  const title = useWorkspace(props.reference, (w) => w.title || w.name);
  const select = props.switchWorkspace;
  if (switching && select)
    return (
      <Workspaces
        current={props.reference}
        select={(ws) => {
          setSwitch(false);
          select(ws);
        }}
        back={() => setSwitch(false)}
      />
    );
  return (
    <Document
      reference={props.reference}
      title={title || "Workboard"}
      openAgent={props.openAgent}
      spaces={select ? () => setSwitch(true) : undefined}
      legacy={<LegacyBoard {...props} />}
      detail={props.detail}
      showDetails={(view) => {
        showDetails(layout, view);
        props.dismiss?.();
      }}
    />
  );
}

export function Sidebar({ theme, active, navigation, dismiss, layout }: PluginSidebarViewProps) {
  return (
    <ThemeContext.Provider value={theme}>
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        {active.workspace ? (
          <Board
            key={active.workspace.key}
            reference={active.workspace}
            active={active.agent ?? undefined}
            dismiss={layout.compact ? dismiss : undefined}
            switchWorkspace={navigation.openWorkspace}
            openAgent={navigation.openAgent}
          />
        ) : (
          <Workspaces select={navigation.openWorkspace} />
        )}
      </View>
    </ThemeContext.Provider>
  );
}
export function Panel({ theme, workspaceId, navigation }: PluginWorkspacePanelProps) {
  const reference = useWorkspace(workspaceId, (w) => w.ref);
  return (
    <ThemeContext.Provider value={theme}>
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        {reference ? (
          <Board
            key={reference.key}
            reference={reference}
            openAgent={
              navigation ? (ref) => navigation.openAgent({ serverId: ref.hostId, agentId: ref.id }) : undefined
            }
          />
        ) : (
          <Label muted>Loading workspace…</Label>
        )}
      </View>
    </ThemeContext.Provider>
  );
}

export function Details({
  theme,
  workspaceId,
  navigation,
  tab,
  params,
  revision,
}: PluginWorkspacePanelProps<DetailParams>) {
  const reference = useWorkspace(workspaceId, (w) => w.ref);
  const layout = useWorkspaceLayout(workspaceId);
  return (
    <ThemeContext.Provider value={theme}>
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        {reference ? (
          <View style={{ flex: 1, width: "100%", maxWidth: 960, alignSelf: "center" }}>
            <Board
              key={reference.key + "/" + revision}
              reference={reference}
              detail={{ view: params.view, back: () => leaveDetails(layout, tab.id, params.from) }}
              openAgent={
                navigation ? (ref) => navigation.openAgent({ serverId: ref.hostId, agentId: ref.id }) : undefined
              }
            />
          </View>
        ) : (
          <Label muted style={{ padding: 16 }}>
            Loading workspace…
          </Label>
        )}
      </View>
    </ThemeContext.Provider>
  );
}
