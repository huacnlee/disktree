import { Scroll, Text, View } from "nsh";
import { Icon } from "nsh-icon";
import { Check, ChevronLeft, ChevronRight, File, Folder } from "nsh-icon-tabler";
import { type DirectoryView, type DiskNode, type Metric, formatSize, kind, sizeColor } from "../state/disk";
import { shortPath } from "../state/paths";
import { Button, IconButton, SectionHeader, SizeBar } from "../ui";

const value = (node: DiskNode, metric: Metric) =>
  metric === "files" ? `${node.files.toLocaleString()} files` : formatSize(node[metric]);

/** Explore's details: the selected entry, or the open folder and its contents. */
export function Inspector(p: {
  selection: DiskNode | null;
  current: DiskNode | null;
  listing: DirectoryView | null;
  scanTotal: number;
  metric: Metric;
  marked: (node: DiskNode) => boolean;
  busy: boolean;
  query: string;
  page: number;
  back: () => void;
  open: (node: DiskNode) => void;
  toggleMark: (node: DiskNode) => void;
  choose: (node: DiskNode) => void;
  hover: (node: DiskNode, inside: boolean) => void;
  context: (node: DiskNode, point: { x: number; y: number }) => void;
  changePage: (offset: number) => void;
}) {
  const folder = () => !!p.selection && p.selection.path === p.current?.path;
  const children = () => p.listing?.children || [];
  return (
    <Scroll class="flex-1" contentClass="gap-4 p-4">
      <If when={p.selection}>
        <If when={!folder()}>
          <View class="flex-row">
            <Button label="Back to contents" icon={ChevronLeft} size="sm" variant="ghost" action={p.back} />
          </View>
        </If>
        <View class="gap-1">
          <View class="flex-row items-center gap-2">
            <Icon
              icon={p.selection!.directory ? Folder : File}
              size={16}
              strokeWidth={1.75}
              class="text-muted-foreground"
            />
            <Text class="flex-1 text-base font-semibold text-foreground" style={{ numberOfLines: 1 }}>
              {p.selection!.name}
            </Text>
            <If when={p.marked(p.selection!)}>
              <Icon icon={Check} size={14} strokeWidth={2.25} class="text-mark" />
            </If>
          </View>
          <Text class="font-mono text-[11px] text-muted-foreground" style={{ numberOfLines: 2 }}>
            {shortPath(p.selection!.path)}
          </Text>
        </View>
        <View class="gap-2">
          <Text class="font-mono text-3xl font-medium text-foreground" style={{ fontVariant: ["tabular-nums"], letterSpacing: -0.5 }}>
            {value(p.selection!, p.metric)}
          </Text>
          <SizeBar fraction={p.selection!.size / (p.scanTotal || 1)} color={sizeColor(p.selection!.size)} />
          <Text class="text-xs text-muted-foreground">
            {((100 * p.selection!.size) / (p.scanTotal || 1)).toFixed(1)}% of the scan
          </Text>
        </View>
        <View class="flex-row gap-4 rounded-(--radius) border border-border bg-card p-3">
          <Fact label="Files" value={p.selection!.files.toLocaleString()} />
          <Fact label="Modified" value={new Date(p.selection!.modified * 1000).toLocaleDateString()} />
          <Fact
            label={folder() ? "Largest" : "Kind"}
            value={folder() ? children()[0]?.name || "—" : kind(p.selection!).label}
          />
        </View>
        <If when={!folder()}>
          <View class="flex-row gap-2">
            <Button
              label="Open folder"
              icon={Folder}
              variant="outline"
              disabled={!p.selection!.directory || p.busy}
              action={() => p.open(p.selection!)}
            />
            <Button
              label={p.marked(p.selection!) ? "Unmark" : "Mark"}
              accessibilityLabel={p.marked(p.selection!) ? "Unmark" : "Mark"}
              icon={Check}
              variant={p.marked(p.selection!) ? "secondary" : "outline"}
              action={() => p.toggleMark(p.selection!)}
            />
          </View>
        </If>
      </If>
      <If when={folder()}>
        <View>
          <SectionHeader
            title={`Contents · ${p.listing?.count || 0}`}
            value={
              (p.listing?.count || 0) > (p.listing?.pageSize || 80)
                ? `${p.listing!.offset + 1}–${Math.min(p.listing!.offset + p.listing!.pageSize, p.listing!.count)}`
                : ""
            }
            trailing={() => (
              <If when={(p.listing?.count || 0) > (p.listing?.pageSize || 80)}>
                <IconButton
                  icon={ChevronLeft}
                  size="sm"
                  label="Previous"
                  disabled={p.page === 0 || p.busy}
                  action={() => p.changePage(p.page - (p.listing?.pageSize || 80))}
                />
                <IconButton
                  icon={ChevronRight}
                  size="sm"
                  label="Next"
                  disabled={p.busy || (p.listing?.offset || 0) + (p.listing?.pageSize || 80) >= (p.listing?.count || 0)}
                  action={() => p.changePage((p.listing?.offset || 0) + (p.listing?.pageSize || 80))}
                />
              </If>
            )}
          />
          <If when={!children().length}>
            <Text class="py-4 text-xs text-muted-foreground">
              {p.query ? `No names match “${p.query}”` : "This folder is empty"}
            </Text>
          </If>
          <Each of={children()} key={(node) => node.path}>
            {(node) => (
              <View
                role="button"
                accessibilityLabel={`Select ${node().name}`}
                onContextMenu={(e) => p.context(node(), e.pagePosition)}
                onMouseEnter={() => p.hover(node(), true)}
                onMouseLeave={() => p.hover(node(), false)}
                onPress={() => p.choose(node())}
                class={`-mx-2 gap-1 rounded-(--radius-control) px-2 py-1.5 hover:bg-accent/60 ${p.selection?.path === node().path ? "bg-accent" : ""}`}
              >
                <View class="flex-row items-center gap-2">
                  <View class="size-2 rounded-sm" style={{ backgroundColor: sizeColor(node().size) }} />
                  <Text class="flex-1 text-[13px] text-foreground" style={{ numberOfLines: 1 }}>
                    {node().name}
                  </Text>
                  <If when={p.marked(node())}>
                    <Icon icon={Check} size={13} strokeWidth={2.25} class="text-mark" />
                  </If>
                  <Text class="font-mono text-[11px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                    {p.metric === "files" ? String(node().files) : formatSize(node()[p.metric])}
                  </Text>
                  <If when={node().directory}>
                    <Icon icon={ChevronRight} size={12} class="text-muted-foreground" />
                  </If>
                </View>
              </View>
            )}
          </Each>
        </View>
      </If>
    </Scroll>
  );
}

function Fact(p: { label: string; value: string }) {
  return (
    <View class="flex-1 gap-1" style={{ minWidth: 0 }}>
      <Text class="text-[11px] text-muted-foreground">{p.label}</Text>
      <Text class="text-[13px] text-foreground" style={{ numberOfLines: 1 }}>
        {p.value}
      </Text>
    </View>
  );
}
