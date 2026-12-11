import { Button as BaseButton, Tooltip } from "nsh/base";
import { Text, View } from "nsh";
import { Icon } from "nsh-icon";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

const frame: Record<ButtonVariant, string> = {
  primary: "bg-primary hover:bg-primary/90 active:bg-primary/80",
  secondary: "bg-secondary hover:bg-accent active:bg-accent/70",
  outline: "border border-border bg-transparent hover:bg-accent active:bg-accent/70",
  ghost: "bg-transparent hover:bg-accent active:bg-accent/70",
  danger: "border border-destructive/50 bg-destructive-surface hover:bg-destructive/20 active:bg-destructive/30",
};
const ink: Record<ButtonVariant, string> = {
  primary: "text-primary-foreground",
  secondary: "text-secondary-foreground",
  outline: "text-foreground",
  ghost: "text-foreground",
  danger: "text-destructive",
};
const sizes: Record<ButtonSize, { box: string; text: string; icon: number }> = {
  sm: { box: "h-7 px-2.5 gap-1.5", text: "text-xs", icon: 14 },
  md: { box: "h-8 px-3 gap-2", text: "text-[13px]", icon: 15 },
};

/** The app's text button: a label with optional leading and trailing icons. */
export function Button(p: {
  label: string;
  action: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: string;
  trailingIcon?: string;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  /** Stretches to its parent's width. */
  block?: boolean;
}) {
  const variant = () => p.variant || "secondary";
  const size = () => sizes[p.size || "md"];
  return (
    <BaseButton
      accessibilityLabel={p.accessibilityLabel || p.label}
      disabled={p.disabled}
      busy={p.busy}
      onPress={() => p.action()}
      class={`flex-row items-center justify-center rounded-(--radius-control) transition-transform active:scale-[0.97] disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-ring ${frame[variant()]} ${size().box} ${p.block ? "self-stretch" : ""}`}
    >
      <If when={!!p.icon}>
        <Icon icon={p.icon!} size={size().icon} strokeWidth={1.75} class={ink[variant()]} />
      </If>
      <Text class={`font-medium ${size().text} ${ink[variant()]}`} style={{ numberOfLines: 1 }}>
        {p.label}
      </Text>
      <If when={!!p.trailingIcon}>
        <Icon icon={p.trailingIcon!} size={size().icon} strokeWidth={1.75} class={ink[variant()]} />
      </If>
    </BaseButton>
  );
}

/** A square icon-only button; its label is the tooltip and the screen-reader name. */
export function IconButton(p: {
  icon: string;
  label: string;
  action: () => void;
  disabled?: boolean;
  selected?: boolean;
  tone?: "default" | "muted" | "primary" | "danger";
  size?: ButtonSize;
  /** Shortcut shown in the tooltip, as `⌘R`. */
  shortcut?: string;
}) {
  const tone = () =>
    p.tone === "danger"
      ? "text-destructive"
      : p.tone === "primary"
        ? "text-primary"
        : p.tone === "muted"
          ? "text-muted-foreground"
          : "text-foreground";
  return (
    <BaseButton
      accessibilityLabel={p.label}
      disabled={p.disabled}
      selected={p.selected}
      onPress={() => p.action()}
      tooltip={
        <Tooltip class="flex-row items-center gap-2 rounded-(--radius-control) border border-border bg-popover px-2 py-1">
          <Text class="text-xs text-popover-foreground">{p.label}</Text>
          <If when={!!p.shortcut}>
            <Text class="font-mono text-[11px] text-muted-foreground">{p.shortcut}</Text>
          </If>
        </Tooltip>
      }
      class={`items-center justify-center rounded-(--radius-control) hover:bg-accent active:bg-accent/70 active:scale-95 transition-transform disabled:opacity-35 focus-visible:ring-2 focus-visible:ring-ring selected:bg-accent ${p.size === "sm" ? "size-6" : "size-8"}`}
    >
      <Icon icon={p.icon} size={p.size === "sm" ? 14 : 16} strokeWidth={1.75} class={tone()} />
    </BaseButton>
  );
}

/** A small neutral count or state label. */
export function Badge(p: { text: string | number; tone?: "neutral" | "primary" | "mark" }) {
  const fill = { neutral: "bg-secondary", primary: "bg-primary/15", mark: "bg-mark-surface" };
  const ink = { neutral: "text-muted-foreground", primary: "text-primary", mark: "text-mark" };
  return (
    <View class={`h-4 min-w-4 items-center justify-center rounded-full px-1.5 ${fill[p.tone || "neutral"]}`}>
      <Text class={`font-mono text-[10px] font-semibold ${ink[p.tone || "neutral"]}`}>{p.text}</Text>
    </View>
  );
}
