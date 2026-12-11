import { Text, View, createAnimatedValue, effect, reduceMotion, type JSX } from "nsh";
import { Icon } from "nsh-icon";

/** Motion tokens: every animation in the app uses one of these. */
export const motion = {
  /** Panels and content swapping in place. */
  enter: { duration: 220, easing: [0.16, 1, 0.3, 1] as [number, number, number, number] },
  /** Layout changes of the treemap. */
  layout: 320,
  /** Values that settle (bars, the selection total). */
  settle: { stiffness: 320, damping: 32 },
};

/** A small heading for a region, with an optional value at its end. */
export function SectionHeader(p: { title: string; value?: string; trailing?: () => JSX.Element }) {
  return (
    <View class="h-7 flex-row items-center gap-2" role="header">
      <Text class="flex-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {p.title}
      </Text>
      <If when={!!p.value}>
        <Text class="font-mono text-[11px] text-muted-foreground">{p.value}</Text>
      </If>
      {p.trailing?.()}
    </View>
  );
}

/** What a region shows when it has nothing: an icon, a sentence and an optional action. */
export function EmptyState(p: { icon: string; title: string; detail?: string; action?: () => JSX.Element }) {
  return (
    <View class="items-center gap-2 px-8 py-12">
      <View class="mb-1 size-10 items-center justify-center rounded-(--radius) bg-secondary">
        <Icon icon={p.icon} size={20} strokeWidth={1.5} class="text-muted-foreground" />
      </View>
      <Text class="text-center text-sm font-medium text-foreground">{p.title}</Text>
      <If when={!!p.detail}>
        <Text class="text-center text-xs leading-5 text-muted-foreground">{p.detail}</Text>
      </If>
      <If when={!!p.action}>
        <View class="mt-2">{p.action!()}</View>
      </If>
    </View>
  );
}

/** A thin bar showing `fraction` (0–1); its fill eases to new values. */
export function SizeBar(p: { fraction: number; color?: string; tone?: "primary" | "mark" | "muted"; height?: 1 | 2 }) {
  const width = createAnimatedValue(0);
  effect(() => {
    const target = Math.max(0, Math.min(1, p.fraction));
    if (reduceMotion()) width.set(target);
    else void width.spring(target, motion.settle);
  });
  return (
    <View class={`${p.height === 1 ? "h-1" : "h-1.5"} overflow-hidden rounded-full bg-secondary`}>
      <View
        class={`h-full rounded-full ${p.color ? "" : p.tone === "mark" ? "bg-mark" : p.tone === "muted" ? "bg-muted-foreground" : "bg-primary"}`}
        style={{
          width: "100%",
          transformOrigin: "left",
          transform: [{ scaleX: width }],
          backgroundColor: p.color,
        }}
      />
    </View>
  );
}

/** A leading icon in a fixed square slot, so labels line up whatever the glyph. */
export function IconSlot(p: { icon: string; class?: string; tint?: string }) {
  return (
    <View class={`size-7 items-center justify-center rounded-(--radius-control) ${p.class || "bg-secondary"}`}>
      <Icon icon={p.icon} size={15} strokeWidth={1.75} class={p.tint || "text-muted-foreground"} />
    </View>
  );
}
