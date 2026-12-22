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
  { id: "cargo-targets", label: "Shared Cargo build output", description: "Build folders in ~/.cargo/targets, often left by deleted checkouts; cargo rebuilds them.", pattern: "~/.cargo/targets/*", olderThanDays: 7, enabled: true },
  { id: "cargo-registry", label: "Cargo download cache", description: "Crates and git sources cargo downloads again when needed.", pattern: "~/.cargo/registry/*", enabled: true },
  { id: "cargo-git", label: "Cargo git checkouts", description: "Git dependencies cargo checks out again when needed.", pattern: "~/.cargo/git/*", enabled: true },
  { id: "rust-toolchains", label: "Old pinned Rust toolchains", description: "Version-pinned toolchains unused for a month; rustup installs them again on demand.", pattern: "~/.rustup/toolchains/1.*", olderThanDays: 30, enabled: true },
  { id: "bun-cache", label: "Bun cache", description: "Bun downloads packages again when needed.", pattern: "~/.bun/install/cache", enabled: true },
  { id: "gradle-cache", label: "Gradle caches", description: "Gradle downloads and rebuilds these when needed.", pattern: "~/.gradle/caches", enabled: true },
  { id: "trash", label: "Trash", description: "Files you already moved to the Trash.", pattern: "~/.local/share/Trash/*", enabled: true },
  { id: "mac-trash", label: "Trash (macOS)", description: "Files you already moved to the Trash.", pattern: "~/.Trash/*", enabled: true },
  { id: "old-downloads", label: "Old downloads", description: "Downloads untouched for three months. Check before removing.", pattern: "~/Downloads/*", olderThanDays: 90, enabled: false },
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

const FOLDER_LIMIT = 150000;
const BATCH = 2000;
const VCS = new Set([".git", ".hg", ".svn", ".jj"]);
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
  /** Folders some rule names, matched or not (too new, too small): build output,
   * caches, dependencies. Searches at any depth do not walk into them. */
  const ruled = new Set<string>();
  let pending: Step[] = [];
  const visit = (step: Step) => {
    const key = `${step.rule}:${step.at}:${step.node.path}`;
    if (seen.has(key)) return;
    seen.add(key);
    const rule = active[step.rule];
    if (step.at === parts[step.rule].length) {
      if (step.node.path !== root.path) ruled.add(step.node.path);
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
  // Nothing inside a match can be shown, so its folder is not walked; a search at
  // any depth also stays out of folders another rule names.
  const skip = (step: Step) => {
    const deep = parts[step.rule].includes("**");
    for (let i = step.node.path.length; i > 0; i = step.node.path.lastIndexOf("/", i - 1)) {
      const path = step.node.path.slice(0, i);
      if (found.has(path) || (deep && ruled.has(path))) return true;
    }
    return false;
  };
  let listed = 0;
  let truncated = false;
  while (pending.length && !truncated) {
    const level = pending.filter((s) => !skip(s));
    pending = [];
    const folders = [...new Set(level.map((s) => s.node.path))];
    for (let start = 0; start < folders.length; start += BATCH) {
      if (listed >= FOLDER_LIMIT) {
        truncated = true;
        break;
      }
      const batch = folders.slice(start, start + BATCH);
      listed += batch.length;
      const children = (await scanner.children?.(snapshot.id, batch)) || {};
      for (const step of level) {
        const entries = children[step.node.path];
        if (!entries) continue;
        const part = parts[step.rule][step.at];
        for (const child of entries) {
          if (part === "**") {
            if (child.directory && !VCS.has(child.name))
              visit({ node: child, rule: step.rule, at: step.at });
          } else if (glob(child.name, part)) visit({ node: child, rule: step.rule, at: step.at + 1 });
        }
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
