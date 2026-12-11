import { Storage } from "nsh";
import type { CleanupRule, DiskNode, RuleMatch, RuleMatches, Scanner, Snapshot } from "./disk";

const KEY = "cleanup-rules";
const MB = 1024 ** 2;
/** Common junk, on by default. Every match is still reviewed before removal. */
export const recommendedRules: CleanupRule[] = [
  { id: "user-cache", label: "App caches", description: "Rebuilt by apps when needed.", pattern: "~/.cache/*", enabled: true },
  { id: "mac-cache", label: "App caches (macOS)", description: "Rebuilt by apps when needed.", pattern: "~/Library/Caches/*", enabled: true },
  { id: "derived-data", label: "Xcode DerivedData", description: "Xcode rebuilds it on the next build.", pattern: "~/Library/Developer/Xcode/DerivedData/*", enabled: true },
  { id: "npm-cache", label: "npm cache", description: "npm downloads packages again when needed.", pattern: "~/.npm/_cacache", enabled: true },
  { id: "node-modules", label: "Unused node_modules", description: "Projects untouched for a month; reinstall with your package manager.", pattern: "node_modules", olderThanDays: 30, enabled: true },
  { id: "rust-target", label: "Rust build output", description: "Rust build output; cargo rebuilds it.", pattern: "target", olderThanDays: 14, minSize: 50 * MB, enabled: true },
  { id: "pycache", label: "Python bytecode", description: "Python recompiles these on import.", pattern: "__pycache__", enabled: true },
  { id: "large-logs", label: "Large log files", description: "Old logs that grew large.", pattern: "*.log", minSize: 10 * MB, enabled: true },
  { id: "noop-work", label: "Old Noop work folders", description: "Temporary agent work folders older than a week.", pattern: "~/.noop/work/*", olderThanDays: 7, enabled: true },
  { id: "ds-store", label: "Finder metadata", description: "Finder view settings; recreated automatically.", pattern: ".DS_Store", enabled: true },
];
/** The recommendations (with the user's on/off choice) followed by the user's rules. */
export async function loadRules(): Promise<CleanupRule[]> {
  let saved: CleanupRule[] = [];
  try {
    saved = JSON.parse((await Storage.getItem(KEY)) || "[]") as CleanupRule[];
  } catch {
    /* Start from the recommendations. */
  }
  const choice = new Map(saved.map((rule) => [rule.id, rule]));
  return [
    ...recommendedRules.map((rule) => ({ ...rule, builtin: true, enabled: choice.get(rule.id)?.enabled ?? rule.enabled })),
    ...saved.filter((rule) => !rule.builtin && !recommendedRules.some((r) => r.id === rule.id)),
  ];
}
export function saveRules(rules: CleanupRule[]) {
  void Storage.setItem(KEY, JSON.stringify(rules)).catch(() => {});
}
/** A short description of a rule's conditions: "older than 7 days · ≥ 100 MB". */
export function describe(rule: CleanupRule, formatSize: (n: number) => string) {
  const parts = [];
  if (rule.olderThanDays) parts.push(`older than ${rule.olderThanDays} days`);
  if (rule.minSize) parts.push(`≥ ${formatSize(rule.minSize)}`);
  return parts.join(" · ") || "any age, any size";
}
/** Parses "100 MB", "2g", "500k" into bytes; 0 for an empty or invalid value. */
export function parseSize(text: string): number {
  const m = /^\s*([\d.]+)\s*([kmgt]?)b?\s*$/i.exec(text);
  if (!m) return 0;
  const power = " kmgt".indexOf(m[2].toLowerCase() || " ");
  return Math.round(Number(m[1]) * 1024 ** Math.max(0, power));
}

/** Whether `name` matches one pattern name: `*` any run, `?` one character. */
export function glob(name: string, pattern: string): boolean {
  const source = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${source}$`).test(name);
}
/** A pattern as path names: `~` is home, a bare name matches at any depth below
 * the scan, another relative pattern is relative to the scan. */
export function segments(pattern: string, root: string, home: string): string[] {
  let p = pattern.trim().replace(/\/+$/, "");
  if (p === "~" || p.startsWith("~/")) p = home.replace(/\/+$/, "") + p.slice(1);
  else if (!p.startsWith("/")) p = root.replace(/\/+$/, "") + (p.includes("/") ? "/" : "/**/") + p;
  return p.split("/").filter(Boolean);
}
/** Pattern positions reachable once the scan root's own names are matched. */
function align(names: string[], parts: string[], at: number, out: Set<number>) {
  if (!names.length) return void out.add(at);
  const part = parts[at];
  if (part === undefined) return;
  if (part === "**") {
    align(names, parts, at + 1, out);
    align(names.slice(1), parts, at, out);
  } else if (glob(names[0], part)) align(names.slice(1), parts, at + 1, out);
}

const FOLDER_LIMIT = 20000;
/** Finds the scanned entries matching the enabled rules, largest first, leaving
 * out entries inside another match. Folders are listed a level at a time. */
export async function findMatches(
  scanner: Scanner,
  snapshot: Snapshot,
  rules: CleanupRule[],
  home: string,
  now = Date.now(),
): Promise<RuleMatches> {
  const root = snapshot.root;
  const rootNames = root.path.split("/").filter(Boolean);
  type Step = { node: DiskNode; rule: number; at: number };
  // Without a known home folder, `~` rules are skipped rather than read from `/`.
  const active = rules.filter(
    (r) => r.enabled && r.pattern.trim() && (home || !r.pattern.trim().startsWith("~")),
  );
  const parts = active.map((r) => segments(r.pattern, root.path, home));
  const seen = new Set<string>();
  const found = new Map<string, RuleMatch>();
  let pending: Step[] = [];
  const visit = (step: Step) => {
    const key = `${step.rule}:${step.at}:${step.node.path}`;
    if (seen.has(key)) return;
    seen.add(key);
    const rule = active[step.rule];
    if (step.at === parts[step.rule].length) {
      const oldEnough = !rule.olderThanDays || step.node.modified * 1000 < now - rule.olderThanDays * 86_400_000;
      if (step.node.path !== root.path && oldEnough && step.node.size >= (rule.minSize || 0) && !found.has(step.node.path))
        found.set(step.node.path, { ...step.node, rule: rule.id });
      return;
    }
    if (parts[step.rule][step.at] === "**") visit({ ...step, at: step.at + 1 });
    if (step.node.directory) pending.push(step);
  };
  active.forEach((_, rule) => {
    const starts = new Set<number>();
    align(rootNames, parts[rule], 0, starts);
    for (const at of starts) visit({ node: root, rule, at });
  });
  let listed = 0;
  let truncated = false;
  while (pending.length) {
    const steps = pending;
    pending = [];
    const paths = [...new Set(steps.map((s) => s.node.path))];
    if (listed + paths.length > FOLDER_LIMIT) {
      truncated = true;
      break;
    }
    listed += paths.length;
    const children = (await scanner.children?.(snapshot.id, paths)) || {};
    for (const step of steps) {
      const part = parts[step.rule][step.at];
      for (const child of children[step.node.path] || []) {
        if (part === "**") {
          if (child.directory) visit({ node: child, rule: step.rule, at: step.at });
        } else if (glob(child.name, part)) visit({ node: child, rule: step.rule, at: step.at + 1 });
      }
    }
  }
  // A match inside another match is left out: walk each path's ancestors.
  const kept = [...found.values()].filter((match) => {
    for (let i = match.path.lastIndexOf("/"); i > 0; i = match.path.lastIndexOf("/", i - 1))
      if (found.has(match.path.slice(0, i))) return false;
    return true;
  });
  kept.sort((a, b) => b.size - a.size);
  return { matches: kept, size: kept.reduce((sum, m) => sum + m.size, 0), truncated };
}
