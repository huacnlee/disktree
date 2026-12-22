import { LayoutAnimation, Scroll, Text, View, effect, reduceMotion, signal } from "nsh";
import { Collapsible } from "nsh/base";
import { Icon } from "nsh-icon";
import {
  AdjustmentsHorizontal,
  BrandApple,
  BrandNpm,
  BrandPython,
  BrandRust,
  ChevronRight,
  Database,
  Eye,
  FileText,
  Filter,
  Hammer,
  Package,
  Refresh,
  Robot,
  Sparkles,
  Trash,
  Download,
} from "nsh-icon-tabler";
import { type CleanupRule, type DiskNode, type RuleMatch, type RuleMatches, formatSize } from "../state/disk";
import { Badge, Button, Checkbox, EmptyState, IconButton, IconSlot, SizeBar, motion } from "../ui";
import { shortPath } from "../state/paths";

const icons: Record<string, string> = {
  "user-cache": Database,
  "mac-cache": BrandApple,
  "derived-data": Hammer,
  "npm-cache": BrandNpm,
  "node-modules": Package,
  "rust-target": BrandRust,
  pycache: BrandPython,
  "large-logs": FileText,
  "noop-work": Robot,
  "ds-store": BrandApple,
  "cargo-targets": BrandRust,
  "cargo-registry": Database,
  "cargo-git": Database,
  "rust-toolchains": BrandRust,
  "bun-cache": Database,
  "gradle-cache": Database,
  trash: Trash,
  "mac-trash": Trash,
  "old-downloads": Download,
};
/** "3 days ago", "5 months ago": how long an entry has gone untouched. */
export function age(seconds: number, now = Date.now()) {
  if (!seconds) return "";
  const days = Math.floor((now / 1000 - seconds) / 86400);
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 45) return `${days} days ago`;
  if (days < 540) return `${Math.round(days / 30)} months ago`;
  return `${Math.round(days / 365)} years ago`;
}

interface Group {
  rule: CleanupRule;
  items: RuleMatch[];
  size: number;
}
const PREVIEW = 6;

/** The app's main view: what Disktree recommends removing, grouped by rule, with
 * selection by group or by item. The selection is the cleanup list in the panel. */
export function CleanupView(p: {
  result: RuleMatches | null;
  searching: boolean;
  scanned: boolean;
  scanning: boolean;
  root: string;
  rules: CleanupRule[];
  selected: (node: DiskNode) => boolean;
  select: (nodes: DiskNode[], on: boolean) => void;
  reveal: (node: DiskNode) => void;
  refresh: () => void;
  editRules: () => void;
}) {
  const open = signal(new Set<string>());
  const showAll = signal(new Set<string>());
  const groups = (): Group[] => {
    const matches = p.result?.matches || [];
    return p.rules
      .filter((rule) => rule.enabled)
      .map((rule) => {
        const items = matches.filter((m) => m.rule === rule.id);
        return { rule, items, size: items.reduce((sum, m) => sum + m.size, 0) };
      })
      .filter((g) => g.items.length)
      .sort((a, b) => b.size - a.size);
  };
  const total = () => p.result?.size || 0;
  const count = () => p.result?.matches.length || 0;
  const all = () => p.result?.matches || [];
  const allSelected = () => all().length > 0 && all().every((m) => p.selected(m));
  const toggleOpen = (id: string) => {
    if (!reduceMotion()) LayoutAnimation.configureNext({ duration: 200, update: { type: "easeInEaseOut" } });
    open.update((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  // Opens the largest group the first time there is one; after that, only the user opens and closes groups.
  let opened = false;
  effect(() => {
    const first = groups()[0];
    if (first && !opened) {
      opened = true;
      open.set(new Set([first.rule.id]));
    }
  });
  return (
    <Scroll class="flex-1" contentClass="px-6 pb-8 pt-6 gap-6">
      <View class="flex-row items-end gap-4">
        <View class="flex-1 gap-1">
          <Text class="text-[13px] text-muted-foreground">
            {p.scanning || p.searching
              ? "Looking for things you can remove…"
              : p.scanned
                ? `Can be freed in ${shortPath(p.root)}`
                : "Scan a folder to find things you can remove"}
          </Text>
          <View class="flex-row items-baseline gap-3">
            <Text class="font-mono text-4xl font-medium text-foreground" style={{ fontVariant: ["tabular-nums"], letterSpacing: -1 }}>
              {p.searching && !p.result ? "—" : formatSize(total())}
            </Text>
            <Text class="text-[13px] text-muted-foreground">
              {count() ? `${count()} items in ${groups().length} groups` : ""}
            </Text>
          </View>
        </View>
        <IconButton icon={Refresh} label="Look again" disabled={p.searching || !p.scanned} action={p.refresh} />
        <Button label="Rules" icon={AdjustmentsHorizontal} variant="outline" action={p.editRules} />
        <Button
          label={allSelected() ? "Deselect all" : "Select all"}
          variant={allSelected() ? "secondary" : "primary"}
          disabled={!count()}
          action={() => p.select(all(), !allSelected())}
        />
      </View>

      <If when={!!p.result?.truncated}>
        <Text class="text-xs text-muted-foreground">
          The scan is very large; Disktree stopped looking early. Narrow a rule to see the rest.
        </Text>
      </If>

      <If when={(p.searching || p.scanning) && !groups().length}>
        <View class="gap-2">
          <Each of={[0, 1, 2, 3]}>
            {() => <View class="h-14 rounded-(--radius) border border-border bg-card opacity-60" />}
          </Each>
        </View>
      </If>

      <If when={!p.searching && !p.scanning && !groups().length}>
        <View class="rounded-(--radius) border border-dashed border-border">
          <EmptyState
            icon={Sparkles}
            title={p.scanned ? "Nothing to clean up here" : "No scan yet"}
            detail={
              p.scanned
                ? `None of the ${p.rules.filter((r) => r.enabled).length} rules matched anything in ${shortPath(p.root)}. Add a rule for files you know you don't need.`
                : "Disktree checks the scanned folder against cleanup rules."
            }
            action={() => <Button label="Edit rules" icon={AdjustmentsHorizontal} variant="outline" action={p.editRules} />}
          />
        </View>
      </If>

      <View class="gap-2">
        <Each of={groups()} key={(g) => g.rule.id}>
          {(group) => {
            const picked = () => group().items.filter((m) => p.selected(m)).length;
            const visible = () =>
              showAll().has(group().rule.id) ? group().items : group().items.slice(0, PREVIEW);
            return (
              <View class="overflow-hidden rounded-(--radius) border border-border bg-card">
                <Collapsible
                  open={open().has(group().rule.id)}
                  reveal
                  revealSpring={motion.settle}
                  content={
                    <View class="border-t border-border py-1">
                      <Each of={visible()} key={(m) => m.path}>
                        {(match) => (
                          <MatchRow
                            node={match()}
                            selected={p.selected(match())}
                            select={(on) => p.select([match()], on)}
                            reveal={() => p.reveal(match())}
                          />
                        )}
                      </Each>
                      <If when={group().items.length > PREVIEW && !showAll().has(group().rule.id)}>
                        <View class="flex-row pl-[76px] py-1">
                          <Button
                            label={`Show ${group().items.length - PREVIEW} more`}
                            variant="ghost"
                            size="sm"
                            action={() => showAll.update((s) => new Set(s).add(group().rule.id))}
                          />
                        </View>
                      </If>
                    </View>
                  }
                >
                  <View class="h-16 flex-row items-center gap-3 px-4">
                    <Checkbox
                      label={`Select ${group().rule.label}`}
                      checked={picked() === group().items.length}
                      indeterminate={picked() > 0 && picked() < group().items.length}
                      change={(on) => p.select(group().items, on)}
                    />
                    <View
                      role="button"
                      accessibilityLabel={`${open().has(group().rule.id) ? "Hide" : "Show"} ${group().rule.label}`}
                      accessibilityState={{ expanded: open().has(group().rule.id) }}
                      onPress={() => toggleOpen(group().rule.id)}
                      class="flex-1 flex-row items-center gap-3 self-stretch"
                    >
                      <IconSlot icon={icons[group().rule.id] || Filter} />
                      <View class="flex-1 gap-1">
                        <View class="flex-row items-center gap-2">
                          <Text class="text-sm font-medium text-card-foreground">{group().rule.label}</Text>
                          <Badge
                            text={picked() ? `${picked()} of ${group().items.length}` : group().items.length}
                            tone={picked() ? "primary" : "neutral"}
                          />
                        </View>
                        <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
                          {group().rule.description || group().rule.pattern}
                        </Text>
                      </View>
                      <View class="w-28 gap-1.5">
                        <Text class="text-right font-mono text-sm text-card-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                          {formatSize(group().size)}
                        </Text>
                        <SizeBar fraction={group().size / (total() || 1)} tone="muted" height={1} />
                      </View>
                      <Icon
                        icon={ChevronRight}
                        size={16}
                        class="text-muted-foreground"
                        style={{ transform: [{ rotate: open().has(group().rule.id) ? "90deg" : "0deg" }] }}
                      />
                    </View>
                  </View>
                </Collapsible>
              </View>
            );
          }}
        </Each>
      </View>
    </Scroll>
  );
}

/** One recommended entry: its checkbox, name, folder, age and size. */
function MatchRow(p: { node: DiskNode; selected: boolean; select: (on: boolean) => void; reveal: () => void }) {
  const folder = () => shortPath(p.node.path.slice(0, p.node.path.lastIndexOf("/")) || "/");
  return (
    <View
      onPress={() => p.select(!p.selected)}
      class={`h-11 flex-row items-center gap-3 pl-4 pr-3 hover:bg-accent/60 ${p.selected ? "bg-primary/5" : ""}`}
    >
      <Checkbox label={`Select ${p.node.path}`} checked={p.selected} change={p.select} />
      <View class="w-7" />
      <View class="flex-1 gap-0.5" style={{ minWidth: 0 }}>
        <Text class="text-[13px] text-card-foreground" style={{ numberOfLines: 1 }}>
          {p.node.name}
        </Text>
        <Text class="font-mono text-[11px] text-muted-foreground" style={{ numberOfLines: 1, textOverflow: "ellipsis-middle" }}>
          {folder()}
        </Text>
      </View>
      <Text class="w-28 text-right text-xs text-muted-foreground">{age(p.node.modified)}</Text>
      <Text class="w-20 text-right font-mono text-[13px] text-card-foreground" style={{ fontVariant: ["tabular-nums"] }}>
        {formatSize(p.node.size)}
      </Text>
      <IconButton icon={Eye} label={`Show ${p.node.name} in Explore`} tone="muted" size="sm" action={p.reveal} />
    </View>
  );
}
