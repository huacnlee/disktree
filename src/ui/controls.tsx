import {
  Checkbox as BaseCheckbox,
  Input as BaseInput,
  Menu as BaseMenu,
  Sheet,
  MenuItem as BaseMenuItem,
  Switch as BaseSwitch,
  Tab,
  Tabs as BaseTabs,
} from "nsh/base";
import { Text, View, type JSX, type ViewRef } from "nsh";
import { isAvailable as desktopAvailable, titleBar } from "nsh/desktop";
import { Icon } from "nsh-icon";
import { Check, Minus } from "nsh-icon-tabler";
import { Badge } from "./button";

/** Checked, unchecked or indeterminate ("some items of a group"). */
export function Checkbox(p: {
  checked: boolean;
  indeterminate?: boolean;
  label: string;
  change: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <BaseCheckbox
      checked={p.checked}
      indeterminate={p.indeterminate}
      disabled={p.disabled}
      accessibilityLabel={p.label}
      hitSlop={6}
      onChange={(e) => p.change(e.checked)}
      class="focus-visible:ring-2 focus-visible:ring-ring rounded-sm disabled:opacity-40"
      indicatorClass="size-4 items-center justify-center rounded-sm border border-muted-foreground/50 bg-card checked:border-primary checked:bg-primary indeterminate:border-primary indeterminate:bg-primary transition-colors"
      indicator={
        <Icon
          icon={p.indeterminate ? Minus : Check}
          size={12}
          strokeWidth={2.5}
          class="text-primary-foreground"
          style={{ opacity: p.checked || p.indeterminate ? 1 : 0 }}
        />
      }
    />
  );
}

/** An on/off setting that takes effect at once. */
export function Switch(p: { checked: boolean; label: string; change: (on: boolean) => void }) {
  return (
    <BaseSwitch
      checked={p.checked}
      accessibilityLabel={p.label}
      onChange={(e) => p.change(e.checked)}
      class="rounded-full focus-visible:ring-2 focus-visible:ring-ring"
      trackClass="h-4 w-7 rounded-full bg-input p-0.5 checked:bg-primary transition-colors"
      thumbClass="size-3 rounded-full bg-card shadow-sm checked:translate-x-3 transition-transform"
    />
  );
}

export interface TabItem<K extends string> {
  key: K;
  label: string;
  icon?: string;
  count?: number;
}
/** A row of tabs with a sliding indicator: `segmented` is a pill track (view switchers),
 * `underline` a section header (panels). */
export function Tabs<K extends string>(p: {
  value: K;
  change: (key: K) => void;
  items: TabItem<K>[];
  label: string;
  look?: "segmented" | "underline";
}) {
  const segmented = () => p.look !== "underline";
  return (
    <BaseTabs
      orientation="horizontal"
      accessibilityLabel={p.label}
      indicatorClass={
        segmented()
          ? "inset-y-0.5 rounded-[5px] bg-card shadow-sm border border-border"
          : "bottom-0 h-0.5 mx-3 rounded-full bg-primary"
      }
      class={
        segmented()
          ? "flex-row rounded-(--radius-control) bg-secondary p-0.5"
          : "flex-row border-b border-border px-2"
      }
    >
      <Each of={p.items} key={(item) => item.key}>
        {(item) => (
          <Tab
            selected={p.value === item().key}
            accessibilityLabel={item().label}
            onPress={() => p.change(item().key)}
            class={`flex-row items-center justify-center gap-1.5 focus-visible:ring-2 focus-visible:ring-ring rounded-[5px] ${segmented() ? "h-7 px-3" : "flex-1 h-10 px-2"}`}
          >
            <If when={!!item().icon}>
              <Icon
                icon={item().icon!}
                size={14}
                strokeWidth={1.75}
                class={p.value === item().key ? "text-foreground" : "text-muted-foreground"}
              />
            </If>
            <Text
              class={`text-[13px] font-medium ${p.value === item().key ? "text-foreground" : "text-muted-foreground"}`}
            >
              {item().label}
            </Text>
            <If when={!!item().count}>
              <Badge text={item().count!} tone={p.value === item().key ? "primary" : "neutral"} />
            </If>
          </Tab>
        )}
      </Each>
    </BaseTabs>
  );
}

/** A single-line text field. `size="sm"` for toolbars. */
export function Input(p: {
  value: string;
  change: (value: string) => void;
  label: string;
  placeholder?: string;
  submit?: () => void;
  mono?: boolean;
  size?: "sm" | "md";
  autoFocus?: boolean;
  ref?: (node: ViewRef) => void;
  class?: string;
}) {
  return (
    <BaseInput
      ref={(node) => {
        p.ref?.(node);
        if (p.autoFocus) node.focus();
      }}
      accessibilityLabel={p.label}
      value={p.value}
      placeholder={p.placeholder}
      onChange={(e) => p.change(e.value)}
      onSubmit={() => p.submit?.()}
      autoCorrect={false}
      autoCapitalize="none"
      class={`rounded-(--radius-control) border border-input bg-card px-2.5 text-foreground placeholder:text-muted-foreground focus:border-ring ${p.size === "sm" ? "h-7 text-xs" : "h-8 text-[13px]"} ${p.mono ? "font-mono" : ""} ${p.class || ""}`}
    />
  );
}

/** A menu row, with a check for options that are on. */
export function MenuItem(p: { label: string; action: () => void; checked?: boolean; disabled?: boolean; shortcut?: string }) {
  return (
    <BaseMenuItem
      accessibilityLabel={p.label}
      checked={p.checked}
      disabled={p.disabled}
      onSelect={p.action}
      class="h-7 flex-row items-center gap-2 rounded-sm px-2 hover:bg-accent focus:bg-accent disabled:opacity-40"
    >
      <View class="w-4 items-center">
        <If when={!!p.checked}>
          <Icon icon={Check} size={14} strokeWidth={2} class="text-primary" />
        </If>
      </View>
      <Text class="flex-1 text-[13px] text-popover-foreground">{p.label}</Text>
      <If when={!!p.shortcut}>
        <Text class="font-mono text-[11px] text-muted-foreground">{p.shortcut}</Text>
      </If>
    </BaseMenuItem>
  );
}
/** The look of every popup surface (menus, popovers). */
export const popupClass = "min-w-48 rounded-(--radius) border border-border bg-popover p-1 shadow-lg";

/** A menu opened from `trigger`, styled as every popup in the app. */
export function Menu(p: { open: boolean; change: (open: boolean) => void; trigger: JSX.Element; children: JSX.Element }) {
  return (
    <BaseMenu
      open={p.open}
      onOpenChange={(e) => p.change(e.open)}
      placement="bottom"
      align="end"
      offset={6}
      popupClass={popupClass}
      trigger={p.trigger}
    >
      {p.children}
    </BaseMenu>
  );
}

/** A panel that slides in from the right edge over a dimmed window: secondary tasks such as editing rules.
 * Where the window buttons are at the right (Linux, Windows) it starts below the title bar, so its own close
 * button is never under them. */
export function SidePanel(p: {
  open: boolean;
  change: (open: boolean) => void;
  title: string;
  children: JSX.Element;
  footer?: JSX.Element;
}) {
  return (
    <Sheet
      open={p.open}
      side="right"
      accessibilityLabel={p.title}
      onOpenChange={(e) => p.change(e.open)}
      backdropClass="bg-black/30"
      popupClass="w-[400px] border-l border-border bg-background"
      popupStyle={{ top: desktopAvailable && titleBar().right > 0 ? titleBar().height : 0 }}
      footer={p.footer}
      footerClass="border-t border-border px-5 py-4"
    >
      {p.children}
    </Sheet>
  );
}
