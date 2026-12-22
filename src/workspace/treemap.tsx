import { Canvas, Text, View, cleanup, token, type ContextMenuEvent } from "nsh";
import { Icon } from "nsh-icon";
import { ArrowUpRight, Check } from "nsh-icon-tabler";
import { type ScanProgress, type Tile, formatSize, sizeStops, tileColor } from "../state/disk";
import { SizeBar } from "../ui";

const rgba = (hex: string, alpha: number) =>
  `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${alpha})`;

/** One rectangle of the treemap. Its tint is data: the entry's size on the size scale. */
export function MapTile(p: {
  tile: Tile;
  selected: boolean;
  marked: boolean;
  metric: string;
  levels: number;
  zoom: number;
  hover: () => void;
  leave: () => void;
  choose: () => void;
  open: () => void;
  context: (event: ContextMenuEvent) => void;
}) {
  cleanup(() => p.leave());
  const hex = () => tileColor(p.tile.node, p.tile.depth);
  const z = (n: number) => n / p.zoom;
  const wide = (n: number) => p.tile.width * p.zoom > n;
  const tall = (n: number) => p.tile.height * p.zoom > n;
  // Padding and borders set a box's minimum size, so a small tile gets neither:
  // otherwise it would grow past its slot and cover its neighbours.
  const roomy = () => wide(28) && tall(24);
  const edge = () => Math.min(p.tile.width, p.tile.height) * p.zoom;
  return (
    <View
      role="button"
      accessibilityLabel={p.tile.node.name}
      accessibilityState={{ selected: p.selected }}
      onMouseEnter={() => p.hover()}
      onMouseLeave={() => p.leave()}
      onContextMenu={p.context}
      onPress={p.choose}
      class="hover:brightness-125"
      style={{
        position: "absolute",
        left: p.tile.x + z(1),
        top: p.tile.y + z(1),
        width: Math.max(0, p.tile.width - z(2)),
        height: Math.max(0, p.tile.height - z(2)),
        borderRadius: z(Math.min(token("radius-tile"), Math.max(0, edge() - 2) / 2)),
        borderCurve: "continuous",
        overflow: "hidden",
        backgroundColor: p.marked ? token("mark-surface") : rgba(hex(), 0.12),
        backgroundImage: p.marked ? undefined : `linear-gradient(160deg, ${rgba(hex(), 0.1)}, transparent)`,
        borderWidth: edge() < 8 ? 0 : z(p.marked || p.selected ? 2 : 1),
        borderColor: p.marked ? token("mark") : rgba(hex(), p.selected ? 1 : 0.4),
        padding: roomy() ? z(6) : 0,
      }}
    >
      <If when={p.marked}>
        <Canvas
          style={{ pointerEvents: "none", position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
          draw={(ctx, size) => {
            ctx.strokeStyle = token("mark");
            ctx.globalAlpha = 0.18;
            ctx.lineWidth = z(1);
            ctx.beginPath();
            for (let x = -size.height; x < size.width; x += z(10)) {
              ctx.moveTo(x, size.height);
              ctx.lineTo(x + size.height, 0);
            }
            ctx.stroke();
          }}
        />
      </If>
      <If when={wide(64) && tall(24)}>
        <View class="flex-row items-center" style={{ gap: z(5), pointerEvents: "box-none" }}>
          <If when={p.marked}>
            <View
              class="items-center justify-center rounded-full bg-mark"
              style={{ width: z(14), height: z(14) }}
            >
              <Icon icon={Check} size={z(10)} strokeWidth={3} class="text-mark-ink" />
            </View>
          </If>
          <Text
            class="flex-1 font-semibold text-foreground"
            style={{ numberOfLines: 1, fontSize: z(12), pointerEvents: "none" }}
          >
            {p.tile.node.name}
          </Text>
          <If when={p.tile.node.directory && wide(140)}>
            <View
              role="button"
              accessibilityLabel={`Open ${p.tile.node.name}`}
              onPress={p.open}
              class="items-center justify-center rounded-sm hover:bg-foreground/10"
              style={{ width: z(18), height: z(18) }}
            >
              <Icon icon={ArrowUpRight} size={z(13)} class="text-muted-foreground" />
            </View>
          </If>
        </View>
      </If>
      <If when={wide(80) && tall(52) && (p.tile.depth === p.levels || !p.tile.node.children.length)}>
        <Text
          class="font-mono text-foreground"
          style={{
            marginTop: z(4),
            fontSize: z(wide(220) && tall(120) ? 20 : 12),
            fontVariant: ["tabular-nums"],
            letterSpacing: -0.3,
            opacity: 0.85,
            pointerEvents: "none",
          }}
        >
          {p.metric === "files"
            ? `${p.tile.node.files.toLocaleString()} files`
            : formatSize(p.metric === "apparent" ? p.tile.node.apparent : p.tile.node.size)}
        </Text>
      </If>
    </View>
  );
}

/** The treemap before a scan finishes: live progress, or the first-run prompt. */
export function EmptyMap(p: { progress: ScanProgress | null; seconds: number }) {
  return (
    <View class="flex-1 items-center justify-center">
      <If when={p.progress}>
        <View class="w-80 gap-3">
          <Text class="text-xs font-medium text-muted-foreground">Mapping your disk…</Text>
          <Text class="font-mono text-4xl text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
            {formatSize(p.progress!.bytes)}
          </Text>
          <SizeBar fraction={p.progress!.percent / 100} />
          <Text class="font-mono text-xs text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
            {p.progress!.directories.toLocaleString()} folders · {p.progress!.files.toLocaleString()} files ·{" "}
            {p.seconds}s
          </Text>
          <If when={p.progress!.errors > 0}>
            <Text class="text-xs text-muted-foreground">{p.progress!.errors} unreadable, skipped</Text>
          </If>
        </View>
      </If>
      <If when={!p.progress}>
        <Text class="text-lg font-medium text-foreground">See what fills your disk.</Text>
        <Text class="mt-1 text-sm text-muted-foreground">Choose a folder to scan.</Text>
      </If>
    </View>
  );
}

/** The size scale the tiles are tinted with. */
export function SizeLegend() {
  return (
    <View class="flex-row items-center gap-3">
      <Each of={sizeStops}>
        {(stop) => (
          <View class="flex-row items-center gap-1">
            <View class="size-2 rounded-sm" style={{ backgroundColor: stop().color }} />
            <Text class="font-mono text-[10px] text-muted-foreground">{stop().label}</Text>
          </View>
        )}
      </Each>
    </View>
  );
}

/** The app's capacity-ring mark, drawn in the theme's colors. */
export function AppMark() {
  return (
    <Canvas
      style={{ pointerEvents: "none", width: 20, height: 20 }}
      draw={(ctx) => {
        ctx.strokeStyle = token("primary");
        ctx.lineWidth = 1.8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(10, 10, 7.6, -0.7, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(7, 7.4);
        ctx.lineTo(11.6, 7.4);
        ctx.moveTo(7, 10);
        ctx.lineTo(13, 10);
        ctx.moveTo(7, 12.6);
        ctx.lineTo(10.4, 12.6);
        ctx.stroke();
      }}
    />
  );
}
