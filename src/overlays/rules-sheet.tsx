import { Scroll, Text, View, signal } from "nsh";
import { Plus, Trash, X } from "nsh-icon-tabler";
import { type CleanupRule, formatSize } from "../state/disk";
import { describe, parseSize } from "../state/rules";
import { Button, IconButton, Input, SectionHeader, SidePanel, Switch } from "../ui";

/** Turns cleanup rules on and off, and adds or deletes the user's own. */
export function RulesSheet(p: {
  open: boolean;
  change: (open: boolean) => void;
  rules: CleanupRule[];
  update: (rules: CleanupRule[]) => void;
}) {
  const pattern = signal("");
  const days = signal("");
  const size = signal("");
  function add() {
    const text = pattern().trim();
    if (!text) return;
    const rule: CleanupRule = {
      id: `user-${Date.now()}`,
      label: text,
      pattern: text,
      olderThanDays: Number(days()) || undefined,
      minSize: parseSize(size()) || undefined,
      enabled: true,
    };
    p.update([...p.rules, rule]);
    pattern.set("");
    days.set("");
    size.set("");
  }
  const Row = (q: { rule: CleanupRule }) => (
    <View class="min-h-14 flex-row items-center gap-3 px-5 py-2">
      <View class="flex-1 gap-0.5">
        <Text class="text-[13px] font-medium text-foreground">{q.rule.label}</Text>
        <Text class="font-mono text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
          {q.rule.pattern} · {describe(q.rule, formatSize)}
        </Text>
      </View>
      <If when={!q.rule.builtin}>
        <IconButton
          icon={Trash}
          label={`Delete rule ${q.rule.label}`}
          tone="muted"
          size="sm"
          action={() => p.update(p.rules.filter((r) => r.id !== q.rule.id))}
        />
      </If>
      <Switch
        checked={q.rule.enabled}
        label={`Use rule ${q.rule.label}`}
        change={(on) => p.update(p.rules.map((r) => (r.id === q.rule.id ? { ...r, enabled: on } : r)))}
      />
    </View>
  );
  return (
    <SidePanel
      open={p.open}
      change={p.change}
      title="Cleanup rules"
      footer={
        <View class="gap-3">
          <SectionHeader title="New rule" />
          <Input
            label="Rule pattern"
            placeholder="node_modules, *.log, ~/Downloads/*"
            mono
            value={pattern()}
            change={(v) => pattern.set(v)}
            submit={add}
          />
          <View class="flex-row gap-2">
            <Input
              label="Older than days"
              placeholder="Older than (days)"
              class="flex-1"
              value={days()}
              change={(v) => days.set(v)}
              submit={add}
            />
            <Input
              label="At least size"
              placeholder="At least (100 MB)"
              class="flex-1"
              value={size()}
              change={(v) => size.set(v)}
              submit={add}
            />
          </View>
          <Button label="Add rule" icon={Plus} variant="primary" disabled={!pattern().trim()} action={add} />
        </View>
      }
    >
      <View class="h-16 flex-row items-center gap-3 border-b border-border pl-5 pr-3">
        <View class="flex-1 gap-0.5">
          <Text class="text-[15px] font-semibold text-foreground" role="header">
            Cleanup rules
          </Text>
          <Text class="text-xs text-muted-foreground">What Disktree recommends removing.</Text>
        </View>
        <IconButton icon={X} label="Close rules" shortcut="Esc" action={() => p.change(false)} />
      </View>
      <Scroll class="flex-1" contentClass="py-2">
        <View class="px-5 pt-2">
          <SectionHeader title="Recommended" />
        </View>
        <Each of={p.rules.filter((r) => r.builtin)} key={(r) => r.id}>
          {(rule) => <Row rule={rule()} />}
        </Each>
        <If when={p.rules.some((r) => !r.builtin)}>
          <View class="px-5 pt-4">
            <SectionHeader title="Yours" />
          </View>
          <Each of={p.rules.filter((r) => !r.builtin)} key={(r) => r.id}>
            {(rule) => <Row rule={rule()} />}
          </Each>
        </If>
      </Scroll>
    </SidePanel>
  );
}
