import { List, Text, View } from "nsh";
import { Icon } from "nsh-icon";
import { AlertTriangle, File, Folder, ListCheck, Trash, TrashX, X } from "nsh-icon-tabler";
import { type DiskNode, formatSize } from "../state/disk";
import { parentOf, shortPath } from "../state/paths";
import { Button, EmptyState, IconButton } from "../ui";

/** The items chosen for removal, why any of them could not be removed, and the removal actions. */
export function SelectionPanel(p: {
  items: DiskNode[];
  failures: Map<string, string>;
  busy: boolean;
  progress: string;
  remove: (node: DiskNode) => void;
  clear: () => void;
  clearFailed: () => void;
  trash: () => void;
  erase: () => void;
  show: (node: DiskNode) => void;
}) {
  const total = () => p.items.reduce((sum, n) => sum + n.size, 0);
  return (
    <View class="flex-1">
      <View class="gap-1 px-4 pb-3 pt-4">
        <Text class="text-xs text-muted-foreground">Selected to remove</Text>
        <View class="flex-row items-baseline gap-2">
          <Text class="font-mono text-2xl font-medium text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
            {formatSize(total())}
          </Text>
          <Text class="flex-1 text-xs text-muted-foreground">
            {p.items.length ? `${p.items.length} item${p.items.length === 1 ? "" : "s"}` : ""}
          </Text>
          <If when={p.items.length > 0}>
            <Button label="Clear all" size="sm" variant="ghost" disabled={p.busy} action={p.clear} />
          </If>
        </View>
      </View>
      <If when={p.failures.size > 0}>
        <View class="mx-3 mb-2 flex-row items-center gap-2 rounded-(--radius-control) bg-destructive-surface px-3 py-2">
          <Icon icon={AlertTriangle} size={14} class="text-destructive" />
          <Text class="flex-1 text-xs text-destructive">{p.failures.size} could not be removed</Text>
          <Button label="Remove failed" size="sm" variant="ghost" disabled={p.busy} action={p.clearFailed} />
        </View>
      </If>
      <If when={!p.items.length}>
        <View class="flex-1">
          <EmptyState
          icon={ListCheck}
          title="Nothing to clean up yet"
            detail="Check recommendations, or press Space on a tile in Explore."
          />
        </View>
      </If>
      <If when={p.items.length > 0}>
        <List each={p.items} keyExtractor={(n) => n.path} class="flex-1 border-t border-border">
          {(node) => (
            <View
              role="button"
              accessibilityLabel={`Show ${node().name}`}
              onPress={() => p.show(node())}
              class="min-h-11 flex-row items-center gap-3 px-4 py-1.5 hover:bg-accent/60"
            >
              <Icon
                icon={node().directory ? Folder : File}
                size={15}
                strokeWidth={1.6}
                class={p.failures.has(node().path) ? "text-destructive" : "text-muted-foreground"}
              />
              <View class="flex-1 gap-0.5" style={{ minWidth: 0 }}>
                <Text class="text-[13px] text-foreground" style={{ numberOfLines: 1 }}>
                  {node().name}
                </Text>
                <Text
                  class={`text-[11px] ${p.failures.has(node().path) ? "text-destructive" : "font-mono text-muted-foreground"}`}
                  style={{ numberOfLines: 1, textOverflow: p.failures.has(node().path) ? "ellipsis" : "ellipsis-middle" }}
                >
                  {p.failures.get(node().path) || shortPath(parentOf(node().path))}
                </Text>
              </View>
              <Text class="font-mono text-xs text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                {formatSize(node().size)}
              </Text>
              <IconButton
                icon={X}
                size="sm"
                tone="muted"
                label={`Remove ${node().name} from cleanup`}
                disabled={p.busy}
                action={() => p.remove(node())}
              />
            </View>
          )}
        </List>
      </If>
      <View class="gap-2 border-t border-border p-3">
        <If when={!!p.progress}>
          <Text testID="removal-progress" class="font-mono text-[11px] text-muted-foreground" style={{ numberOfLines: 2 }}>
            {p.progress}
          </Text>
        </If>
        <View class="flex-row gap-2">
          <View class="flex-1">
            <Button
              label="Move to Trash"
              icon={Trash}
              variant="primary"
              block
              busy={p.busy && !!p.progress}
              disabled={p.busy || !p.items.length}
              action={p.trash}
            />
          </View>
          <Button
            label="Delete…"
            icon={TrashX}
            variant="danger"
            accessibilityLabel="Delete permanently"
            disabled={p.busy || !p.items.length}
            action={p.erase}
          />
        </View>
      </View>
    </View>
  );
}
