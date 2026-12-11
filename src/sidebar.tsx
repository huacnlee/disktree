import { List, Scroll, Text, View, signal, type JSX } from "nsh";
import { Input } from "nsh/base";
import { Icon } from "nsh-icon";
import {
  AlertTriangle,
  ArrowBackUp,
  File,
  Folder,
  ListCheck,
  Plus,
  Refresh,
  Sparkles,
  Trash,
  TrashX,
  X,
} from "nsh-icon-tabler";
import { homedir } from "os";
import { type CleanupRule, type DiskNode, type RuleMatches, formatSize, sizeColor } from "./disk";
import { describe, parseSize } from "./rules";
import { Button, IconButton, SectionLabel, Toggle, iconTint, mono, palette as C } from "./ui";

const home = (() => {
  try {
    return homedir().replace(/\/+$/, "");
  } catch {
    return "";
  }
})();
/** A path with the home folder shown as `~`. */
export const shortPath = (path: string) =>
  home && (path === home || path.startsWith(home + "/")) ? "~" + path.slice(home.length) : path;

function EmptyState(p: { icon: string; title: string; detail: string }) {
  return (
    <View style={{ alignItems: "center", gap: 8, paddingVertical: 40, paddingHorizontal: 20 }}>
      <Icon icon={p.icon} size={28} strokeWidth={1.5} class={iconTint("#4a4a52")} />
      <Text style={{ fontFamily: mono, fontSize: 12, color: C.text, textAlign: "center" }}>{p.title}</Text>
      <Text style={{ fontFamily: mono, fontSize: 11, color: C.muted, textAlign: "center" }}>{p.detail}</Text>
    </View>
  );
}

/** One entry with its kind icon, name, folder and size. */
function EntryRow(p: {
  node: DiskNode;
  error?: string;
  trailing: () => JSX.Element;
  select?: () => void;
}) {
  return (
    <View
      role="button"
      accessibilityLabel={"Show " + p.node.name}
      onPress={() => p.select?.()}
      class="hover:bg-[#17171b]"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        paddingVertical: 7,
        paddingHorizontal: 12,
        cursor: "pointer",
      }}
    >
      <Icon
        icon={p.node.directory ? Folder : File}
        size={15}
        strokeWidth={1.6}
        class={iconTint(p.error ? "#ff9b8f" : sizeColor(p.node.size))}
        style={{ pointerEvents: "none" }}
      />
      <View style={{ flex: 1, minWidth: 0, gap: 2, pointerEvents: "none" }}>
        <Text style={{ numberOfLines: 1, fontFamily: mono, fontSize: 11, color: C.text }}>{p.node.name}</Text>
        <Text
          style={{
            numberOfLines: p.error ? 2 : 1,
            textOverflow: p.error ? "ellipsis" : "ellipsis-middle",
            fontFamily: mono,
            fontSize: 10,
            color: p.error ? "#ff9b8f" : C.muted,
          }}
        >
          {p.error || shortPath(p.node.path.slice(0, p.node.path.lastIndexOf("/")) || "/")}
        </Text>
      </View>
      <Text style={{ pointerEvents: "none", fontFamily: mono, fontSize: 11, color: C.text, fontVariant: ["tabular-nums"] }}>
        {formatSize(p.node.size)}
      </Text>
      {p.trailing()}
    </View>
  );
}

/** The items collected for removal, their failures, and the removal actions. */
export function CleanupPanel(p: {
  items: DiskNode[];
  failures: Map<string, string>;
  busy: boolean;
  progress: string;
  remove: (node: DiskNode) => void;
  clear: () => void;
  clearFailed: () => void;
  trash: () => void;
  erase: () => void;
  select: (node: DiskNode) => void;
}) {
  const total = () => p.items.reduce((sum, n) => sum + n.size, 0);
  return (
    <View style={{ flex: 1 }}>
      <If when={!p.items.length}>
        <EmptyState
          icon={ListCheck}
          title="Nothing to clean up yet"
          detail="Press Space on a tile, use Mark in Inspect, or add Suggestions."
        />
      </If>
      <If when={p.items.length > 0}>
        <View style={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 6, gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ fontFamily: mono, fontSize: 26, fontWeight: "500", color: C.text, fontVariant: ["tabular-nums"] }}>
              {formatSize(total())}
            </Text>
            <Text style={{ flex: 1, fontFamily: mono, fontSize: 11, color: C.muted }}>
              in {p.items.length} item{p.items.length === 1 ? "" : "s"}
            </Text>
            <Button label="Clear all" leading={X} disabled={p.busy} action={p.clear} />
          </View>
          <If when={p.failures.size > 0}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                padding: 8,
                borderRadius: 6,
                backgroundColor: "#2a1716",
              }}
            >
              <Icon icon={AlertTriangle} size={13} class={iconTint("#ff9b8f")} />
              <Text style={{ flex: 1, fontFamily: mono, fontSize: 10, color: "#ffc6bd" }}>
                {p.failures.size} could not be removed
              </Text>
              <IconButton icon={ArrowBackUp} label="Remove failed" tone="danger" disabled={p.busy} action={p.clearFailed} />
            </View>
          </If>
        </View>
        <List
          each={p.items}
          keyExtractor={(n) => n.path}
          style={{ flex: 1 }}
        >
          {(node) => (
            <EntryRow
              node={node()}
              error={p.failures.get(node().path)}
              select={() => p.select(node())}
              trailing={() => (
                <IconButton
                  icon={X}
                  label={"Remove " + node().name + " from cleanup"}
                  disabled={p.busy}
                  action={() => p.remove(node())}
                />
              )}
            />
          )}
        </List>
        <View style={{ padding: 12, gap: 8, borderTopWidth: 1, borderColor: C.line, backgroundColor: "#131315" }}>
          <If when={!!p.progress}>
            <Text testID="removal-progress" style={{ fontFamily: mono, fontSize: 10, color: C.muted, numberOfLines: 2 }}>
              {p.progress}
            </Text>
          </If>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button label="Move to Trash" leading={Trash} active disabled={p.busy || !p.items.length} action={p.trash} />
            </View>
            <Button label="Delete…" leading={TrashX} danger accessibilityLabel="Delete permanently" disabled={p.busy || !p.items.length} action={p.erase} />
          </View>
        </View>
      </If>
    </View>
  );
}

/** Recommended and user rules, their matches grouped by rule, and the rule editor. */
export function SuggestionsPanel(p: {
  rules: CleanupRule[];
  result: RuleMatches | null;
  searching: boolean;
  queued: Set<string>;
  scanned: boolean;
  toggleRule: (id: string, on: boolean) => void;
  addRule: (rule: CleanupRule) => void;
  deleteRule: (id: string) => void;
  add: (nodes: DiskNode[]) => void;
  refresh: () => void;
  select: (node: DiskNode) => void;
}) {
  const expanded = signal(new Set<string>());
  const editing = signal(false);
  const pattern = signal("");
  const days = signal("");
  const size = signal("");
  const groups = () => {
    const matches = p.result?.matches || [];
    return p.rules
      .filter((rule) => rule.enabled)
      .map((rule) => {
        const items = matches.filter((m) => m.rule === rule.id);
        return { rule, items, size: items.reduce((sum, m) => sum + m.size, 0) };
      })
      .filter((group) => group.items.length)
      .sort((a, b) => b.size - a.size);
  };
  const pending = () => (p.result?.matches || []).filter((m) => !p.queued.has(m.path));
  function submit() {
    if (!pattern().trim()) return;
    p.addRule({
      id: "user-" + Date.now(),
      label: pattern().trim(),
      pattern: pattern().trim(),
      olderThanDays: Number(days()) || undefined,
      minSize: parseSize(size()) || undefined,
      enabled: true,
    });
    pattern.set("");
    days.set("");
    size.set("");
    editing.set(false);
  }
  return (
    <Scroll style={{ flex: 1 }}>
      <View style={{ paddingVertical: 12, gap: 14 }}>
        <View style={{ paddingHorizontal: 12, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
            <Text style={{ fontFamily: mono, fontSize: 26, fontWeight: "500", color: C.text, fontVariant: ["tabular-nums"] }}>
              {p.searching ? "…" : formatSize(p.result?.size || 0)}
            </Text>
            <Text style={{ flex: 1, fontFamily: mono, fontSize: 11, color: C.muted }}>
              {p.searching ? "Looking for junk…" : `${p.result?.matches.length || 0} suggestions`}
            </Text>
            <IconButton icon={Refresh} label="Find suggestions again" disabled={p.searching || !p.scanned} action={p.refresh} />
          </View>
          <Button
            label={`Add all ${pending().length} to cleanup`}
            leading={Plus}
            active
            disabled={!pending().length}
            action={() => p.add(pending())}
          />
          <If when={!!p.result?.truncated}>
            <Text style={{ fontFamily: mono, fontSize: 10, color: C.muted }}>
              Stopped early in a very large scan; narrow a rule to see the rest.
            </Text>
          </If>
        </View>
        <If when={!p.searching && !groups().length}>
          <EmptyState
            icon={Sparkles}
            title={p.scanned ? "No junk found here" : "Scan a folder first"}
            detail="Suggestions come from the rules below, matched against the scan."
          />
        </If>
        <Each of={groups()} key={(g) => g.rule.id}>
          {(group) => (
            <View style={{ gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 4 }}>
                <Text style={{ flex: 1, fontFamily: mono, fontSize: 11, fontWeight: "600", color: C.text }}>
                  {group().rule.label}
                </Text>
                <Text style={{ fontFamily: mono, fontSize: 10, color: C.muted }}>
                  {group().items.length} · {formatSize(group().size)}
                </Text>
                <IconButton
                  icon={Plus}
                  tone="accent"
                  label={`Add ${group().rule.label} to cleanup`}
                  disabled={group().items.every((m) => p.queued.has(m.path))}
                  action={() => p.add(group().items.filter((m) => !p.queued.has(m.path)))}
                />
              </View>
              <Each
                of={expanded().has(group().rule.id) ? group().items : group().items.slice(0, 4)}
                key={(m) => m.path}
              >
                {(match) => (
                  <EntryRow
                    node={match()}
                    select={() => p.select(match())}
                    trailing={() => (
                      <IconButton
                        icon={p.queued.has(match().path) ? ListCheck : Plus}
                        tone={p.queued.has(match().path) ? "accent" : "muted"}
                        label={`Add ${match().name} to cleanup`}
                        disabled={p.queued.has(match().path)}
                        action={() => p.add([match()])}
                      />
                    )}
                  />
                )}
              </Each>
              <If when={group().items.length > 4 && !expanded().has(group().rule.id)}>
                <View
                  role="button"
                  accessibilityLabel={`Show all ${group().rule.label}`}
                  onPress={() => expanded.update((s) => new Set(s).add(group().rule.id))}
                  class="hover:bg-[#17171b]"
                  style={{ paddingHorizontal: 36, paddingVertical: 6, cursor: "pointer" }}
                >
                  <Text style={{ fontFamily: mono, fontSize: 10, color: C.amber }}>
                    Show {group().items.length - 4} more
                  </Text>
                </View>
              </If>
            </View>
          )}
        </Each>
        <View style={{ height: 1, backgroundColor: C.line, marginHorizontal: 12 }} />
        <View style={{ paddingHorizontal: 12, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <SectionLabel text="RULES" />
            </View>
            <IconButton icon={editing() ? X : Plus} label={editing() ? "Cancel new rule" : "New rule"} action={() => editing.update((v) => !v)} />
          </View>
          <If when={editing()}>
            <View style={{ gap: 6, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: "#0c0c0e" }}>
              <Input
                accessibilityLabel="Rule pattern"
                placeholder="~/.noop/work/*  ·  node_modules  ·  *.tmp"
                value={pattern()}
                onChange={(e) => pattern.set(e.value)}
                onSubmit={submit}
                autoCorrect={false}
                autoCapitalize="none"
                style={{ fontFamily: mono, fontSize: 11, color: C.text, placeholderColor: C.muted, padding: 7, borderRadius: 5, backgroundColor: "#18181c" }}
              />
              <View style={{ flexDirection: "row", gap: 6 }}>
                <Input
                  accessibilityLabel="Older than days"
                  placeholder="Older than (days)"
                  value={days()}
                  onChange={(e) => days.set(e.value)}
                  onSubmit={submit}
                  style={{ flex: 1, fontFamily: mono, fontSize: 11, color: C.text, placeholderColor: C.muted, padding: 7, borderRadius: 5, backgroundColor: "#18181c" }}
                />
                <Input
                  accessibilityLabel="At least size"
                  placeholder="At least (100 MB)"
                  value={size()}
                  onChange={(e) => size.set(e.value)}
                  onSubmit={submit}
                  style={{ flex: 1, fontFamily: mono, fontSize: 11, color: C.text, placeholderColor: C.muted, padding: 7, borderRadius: 5, backgroundColor: "#18181c" }}
                />
              </View>
              <Text style={{ fontFamily: mono, fontSize: 10, color: C.muted }}>
                A bare name matches at any depth; * matches within a name, ** any folders.
              </Text>
              <Button label="Add rule" leading={Plus} active disabled={!pattern().trim()} action={submit} />
            </View>
          </If>
          <Each of={p.rules} key={(r) => r.id}>
            {(rule) => (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
                <Toggle checked={rule().enabled} label={`Use rule ${rule().label}`} change={(on) => p.toggleRule(rule().id, on)} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={{ numberOfLines: 1, fontFamily: mono, fontSize: 11, color: rule().enabled ? C.text : C.muted }}>
                    {rule().label}
                  </Text>
                  <Text style={{ numberOfLines: 1, fontFamily: mono, fontSize: 10, color: C.muted }}>
                    {rule().pattern} · {describe(rule(), formatSize)}
                  </Text>
                </View>
                <If when={!rule().builtin}>
                  <IconButton icon={Trash} tone="danger" label={`Delete rule ${rule().label}`} action={() => p.deleteRule(rule().id)} />
                </If>
              </View>
            )}
          </Each>
        </View>
      </View>
    </Scroll>
  );
}
