import { expect, test } from "nsh/test";
import { kind, mosaic, sizeStops, sizeColor, type DiskNode, type Scanner } from "../src/state/disk";
import { findMatches, glob, recommendedRules } from "../src/state/rules";
test("file categories prefer specific path segments", () => {
  const cases = [
    ["/Users/jason/work/project/.git/objects", "Git"],
    ["/Users/jason/work/project/target-gallery", "Builds"],
    ["/Users/jason/work/pkg/mod", "Caches"],
    ["/Users/jason/work/project/cache", "Caches"],
    ["/Users/jason/work/project/src/main.ts", "Code"],
    ["/Users/jason/work/project/photo.jpg", "Media"],
    ["/Users/jason/.rustup/toolchains", "Toolchains"],
    ["/Users/jason/.codex/sessions", "Agent data"],
    ["/Users/jason/Dropbox/notes", "Synced"],
    ["/Users/jason/Documents/letter.pdf", "Documents"],
  ];
  for (const [path, label] of cases) {
    const actual = kind({ path } as DiskNode);
    expect(actual.label).toBe(label);
  }
});
test("treemap partitions its measured area and uses the disk-size color scale", () => {
  const data = {
    path: "/fixture",
    apparent: 3,
    files: 1,
    directory: false,
    modified: 0,
    children: [],
  };
  const nodes: DiskNode[] = [
    { ...data, name: "a", size: 3 },
    { ...data, name: "b", size: 1 },
  ];
  const tiles = mosaic(nodes, 976, 680, "size", 2);
  expect(tiles.map((t) => [t.x, t.y, t.width, t.height])).toEqual([
    [0, 0, 732, 680],
    [732, 0, 244, 680],
  ]);
  for (const stop of sizeStops) expect(sizeColor(stop.bytes)).toBe(stop.color);
});

test("rule matches leave out entries inside another match", async () => {
  const entry = (path: string, directory = true): DiskNode => ({
    path,
    name: path.slice(path.lastIndexOf("/") + 1),
    directory,
    size: 10,
    apparent: 10,
    files: 1,
    modified: 0,
    children: [],
  });
  const tree: Record<string, DiskNode[]> = {
    "/w": [entry("/w/a")],
    "/w/a": [entry("/w/a/target"), entry("/w/a/target-old")],
    "/w/a/target": [entry("/w/a/target/target")],
    "/w/a/target-old": [],
    "/w/a/target/target": [],
  };
  const scanner = {
    children: async (_id: string, paths: string[]) =>
      Object.fromEntries(paths.map((p) => [p, tree[p] || []])),
  } as unknown as Scanner;
  const result = await findMatches(
    scanner,
    { id: "s", root: entry("/w"), total: 0, free: 0, errors: [] },
    [
      { id: "t", label: "t", pattern: "target*", enabled: true },
      { id: "h", label: "h", pattern: "~/.cache/*", enabled: true },
    ],
    "",
  );
  expect(result.matches.map((m) => m.path).sort()).toEqual(["/w/a/target", "/w/a/target-old"]);
});

test("recommended rules cover shared Cargo output and only pinned toolchains", () => {
  const rule = (id: string) => recommendedRules.find((r) => r.id === id)!;
  expect(rule("cargo-targets").pattern).toBe("~/.cargo/targets/*");
  const toolchain = rule("rust-toolchains").pattern.split("/").at(-1)!;
  expect(glob("1.85.0-x86_64-unknown-linux-gnu", toolchain)).toBe(true);
  expect(glob("stable-x86_64-unknown-linux-gnu", toolchain)).toBe(false);
  expect(glob("nightly-x86_64-unknown-linux-gnu", toolchain)).toBe(false);
  expect(rule("old-downloads").enabled).toBe(false);
  expect(new Set(recommendedRules.map((r) => r.id)).size).toBe(recommendedRules.length);
});

test("searches at any depth stay out of named and version-control folders", async () => {
  const now = Date.now();
  const entry = (path: string, modified = 0): DiskNode => ({
    path,
    name: path.slice(path.lastIndexOf("/") + 1),
    directory: true,
    size: 10,
    apparent: 10,
    files: 1,
    modified,
    children: [],
  });
  const tree: Record<string, DiskNode[]> = {
    "/w": [entry("/w/app"), entry("/w/.git")],
    "/w/app": [entry("/w/app/target", now / 1000), entry("/w/app/src")],
    "/w/app/src": [entry("/w/app/src/node_modules")],
    "/w/app/target": [entry("/w/app/target/debug")],
    "/w/.git": [entry("/w/.git/node_modules")],
  };
  const listed: string[] = [];
  const scanner = {
    children: async (_id: string, paths: string[]) => {
      listed.push(...paths);
      return Object.fromEntries(paths.map((p) => [p, tree[p] || []]));
    },
  } as unknown as Scanner;
  const result = await findMatches(
    scanner,
    { id: "s", root: entry("/w"), total: 0, free: 0, errors: [] },
    [
      { id: "t", label: "t", pattern: "target", olderThanDays: 14, enabled: true },
      { id: "n", label: "n", pattern: "node_modules", enabled: true },
    ],
    "",
    now,
  );
  expect(result.matches.map((m) => m.path)).toEqual(["/w/app/src/node_modules"]);
  expect(listed.includes("/w/app/target")).toBe(false);
  expect(listed.includes("/w/.git")).toBe(false);
});
