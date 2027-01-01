import {
  signal,
  Animated,
  createAnimatedValue,
  LayoutAnimation,
  reduceMotion,
  Keyboard,
  keymap,
  computed,
  effect,
  cleanup,
  batch,
  View,
  Text,
  type ViewRef,
} from "nsh";
import { AlertDialog } from "nsh/base";
import { findMatches, loadRules, saveRules } from "../state/rules";
import { Menu, isAvailable as desktopAvailable, Window, currentWindow, titleBar } from "nsh/desktop";
import * as updater from "nsh/updater";
import { Application } from "nsh/desktop";
import { collapseBreadcrumbs } from "../state/breadcrumbs";
import {
  type Scanner,
  type ScanProgress,
  type RemovalProgress,
  type DiskNode,
  type Snapshot,
  type DirectoryView,
  type Metric,
  type CleanupRule,
  type RuleMatches,
  mosaic,
  formatSize,
  within,
} from "../state/disk";
import { Icon } from "nsh-icon";
import {
  ChartTreemap,
  ChevronRight,
  Dots,
  Folder,
  FolderUp,
  Refresh,
  Sparkles,
} from "nsh-icon-tabler";
import { Button, IconButton, Input, Menu as OptionsMenu, MenuItem, SizeBar, Tabs, motion } from "../ui";
import { AppMark, EmptyMap, MapTile, SizeLegend } from "./treemap";
import { CleanupView } from "./cleanup-view";
import { RulesSheet } from "../overlays/rules-sheet";
import { SelectionPanel } from "./selection-panel";
import { Inspector } from "./inspector";
import { home as homeFolder, shortPath } from "../state/paths";

// Runners built from released NSH 0.6.x (a TSX app with a Rust nshm) still
// open the main window themselves (window model v1) and predate the built-in
// update prompt, which landed together with model v2 on main.
const legacyRuntime = typeof updater.promptForUpdate !== "function";

export function App(props: { scanner: Scanner }) {
  if (legacyRuntime) {
    if (desktopAvailable)
      currentWindow().set({
        title: "Disktree",
        titleBar: { style: "hidden", height: 52 },
      });
    return <Explorer scanner={props.scanner} />;
  }
  return (
    <Window
      id="main"
      title="Disktree"
      titleBar={{ style: "hidden", height: 52 }}
      defaultSize={{ width: 1280, height: 850 }}
    >
      {() => <Explorer scanner={props.scanner} />}
    </Window>
  );
}

function Explorer(props: { scanner: Scanner }) {
  const { scanner } = props;
  let activeScan: string | undefined;
  cleanup(() => {
    if (activeScan) void scanner.cancelScan(activeScan).catch(() => {});
  });
  const snapshot = signal<Snapshot | null>(null);
  const current = signal<DiskNode | null>(null);
  const selection = signal<DiskNode | null>(null);
  const path = signal("");
  let filterField: ViewRef | undefined;

  let breadcrumbOverflow: ViewRef | undefined;
  const crumbViewport = signal(0);
  const draftPath = signal("");
  const query = signal("");
  const busy = signal(false);
  const scanProgress = signal<ScanProgress | null>(null);
  const removalProgress = signal<RemovalProgress | null>(null);
  const removalStatus = () => {
    const p = removalProgress();
    if (!p) return "";
    if (removal() === "empty") return "Emptying Trash…";
    return (
      (removal() === "trash" ? "Moving to Trash" : "Deleting") +
      " · " +
      p.percent +
      "% · " +
      (p.files || 0) +
      " of " +
      (p.totalFiles || 0) +
      " files · " +
      formatSize(p.bytes || 0) +
      " of " +
      formatSize(p.totalBytes || 0)
    );
  };
  const scanSeconds = signal(0);
  let stopScanProgress: (() => void) | undefined;
  cleanup(() => stopScanProgress?.());
  async function scanWithProgress(target: string): Promise<Snapshot> {
    const started = Date.now();
    const progressToken = `${started}-${++scanSequence}`;
    activeScan = progressToken;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      scanProgress.set(null);
    };
    stopScanProgress?.();
    stopScanProgress = stop;
    batch(() => {
      scanSeconds.set(0);
      scanProgress.set({
        path: target || "Opening saved folder…",
        percent: 0,
        directories: 0,
        files: 0,
        bytes: 0,
        errors: 0,
      });
    });
    async function poll(): Promise<void> {
      try {
        const progress = await scanner.scanProgress(progressToken);
        if (stopped) return;
        batch(() => {
          if (progress) scanProgress.set(progress);
          scanSeconds.set(Math.floor((Date.now() - started) / 1000));
        });
      } catch {
        /* A progress update must not interrupt the scan. */
      }
      if (!stopped) timer = setTimeout(() => void poll(), 200);
    }
    timer = setTimeout(() => void poll(), 100);
    try {
      return await scanner.scan(target, progressToken);
    } finally {
      activeScan = undefined;
      stop();
      if (stopScanProgress === stop) stopScanProgress = undefined;
    }
  }
    async function promptUpdate() {
    if (!legacyRuntime) return updater.promptForUpdate();
    const update = await updater.checkForUpdate();
    if (!update) {
      message.set("Disktree is up to date.");
      return;
    }
    message.set(`Downloading Disktree ${update.version}…`);
    await updater.downloadUpdate();
    await updater.installAndRestart();
  }
  let scanSequence = 0;
  const message = signal("Choose a folder to discover what fills your disk.");
  const updateAvailable = signal(false);
  function showUpdates() {
    void promptUpdate().catch((error) => message.set(String(error)));
  }
  const hidden = signal(true);
  const metric = signal<Metric>("size");
  const listingMetric = signal<Metric>("size");
  const levels = signal(2);
  const optionsOpen = signal(false);
  const marked = signal<DiskNode[]>([]);
  const removal = signal<"trash" | "delete" | "empty">("trash");
  const editingPath = signal(false);
  const mode = signal<"clean" | "explore">("clean");
  const panel = signal<"details" | "selected">("details");
  const rulesOpen = signal(false);
  /** Why each item that stayed in Cleanup could not be removed. */
  const failures = signal(new Map<string, string>());
  const rules = signal<CleanupRule[]>([]);
  const suggestions = signal<RuleMatches | null>(null);
  const searching = signal(false);
  let suggestRun = 0;
  async function suggest() {
    const data = snapshot();
    if (!data || !scanner.children) return;
    const run = ++suggestRun;
    searching.set(true);
    try {
      const result = await findMatches(scanner, data, rules(), homeFolder);
      if (run === suggestRun) suggestions.set(result);
    } catch (error) {
      if (run === suggestRun) message.set(`Suggestions failed: ${String(error)}`);
    } finally {
      if (run === suggestRun) searching.set(false);
    }
  }
  function updateRules(next: CleanupRule[]) {
    rules.set(next);
    saveRules(next);
    void suggest();
  }
  void loadRules().then((loaded) => {
    rules.set(loaded);
    void suggest();
  });
  /** Adds entries to Cleanup, skipping ones already inside a marked folder. */
  function addToCleanup(nodes: DiskNode[]) {
    if (busy()) return;
    let next = marked();
    for (const node of nodes) {
      if (next.some((n) => within(node.path, n.path))) continue;
      next = [...next.filter((n) => !within(n.path, node.path)), node];
    }
    marked.set(next);
  }
  /** Checks or unchecks recommended entries. */
  function select(nodes: DiskNode[], on: boolean) {
    if (busy()) return;
    if (on) return addToCleanup(nodes);
    // Unchecking an entry also drops a folder marked in Explore that holds it.
    const gone = new Set(
      marked()
        .filter((m) => nodes.some((n) => n.path === m.path || n.path.startsWith(m.path + "/")))
        .map((m) => m.path),
    );
    batch(() => {
      marked.set(marked().filter((n) => !gone.has(n.path)));
      failures.update((f) => new Map([...f].filter(([path]) => !gone.has(path))));
    });
  }
  function clearMarked() {
    batch(() => {
      marked.set([]);
      failures.set(new Map());
    });
  }
  /** Shows an entry in Inspect, opening the folder that holds it. */
  function reveal(node: DiskNode) {
    // A field still being typed in would take the arrows, Space and Return.
    Keyboard.dismiss();
    if (busy() || browseBusy()) return;
    const parent = node.path.slice(0, node.path.lastIndexOf("/")) || "/";
    batch(() => {
      mode.set("explore");
      panel.set("details");
      if (parent !== current()?.path) {
        directoryPath.set(parent);
        page.set(0);
        query.set("");
      }
    });
    selection.set(node);
  }
  async function confirmRemoval(mode: "trash" | "delete" | "empty") {
    if (busy() || browseBusy() || (mode !== "empty" && !marked().length)) return;
    const count = marked().length;
    const size = formatSize(marked().reduce((sum, n) => sum + n.size, 0));
    const { action } = await AlertDialog.show({
      title:
        mode === "empty"
          ? "Empty the system Trash?"
          : mode === "delete"
            ? "Permanently delete?"
            : "Move to Trash?",
      description:
        mode === "empty"
          ? "This cannot be undone."
          : `${count} item${count === 1 ? "" : "s"}, ${size}.` +
            (mode === "trash" ? " You can restore them from the system Trash." : " This cannot be undone."),
      actions: [
        { id: "cancel", label: "Cancel", role: "cancel" },
        {
          id: "confirm",
          label: mode === "empty" ? "Empty Trash" : mode === "delete" ? "Delete" : "Move to Trash",
          role: mode === "trash" ? "default" : "destructive",
        },
      ],
      closeOnEscape: true,
    });
    if (action !== "confirm") return;
    removal.set(mode);
    await commit();
  }
  const pointerInMap = signal(false);
  const hovered = signal(new Map<string, DiskNode>());
  function hoverNode(node: DiskNode, inside: boolean) {
    hovered.update((previous) => {
      if (previous.has(node.path) === inside) return previous;
      const next = new Map(previous);
      if (inside) next.set(node.path, node);
      else next.delete(node.path);
      return next;
    });
  }
  function markAtPointer() {
    const nodes = Array.from(hovered().values()).sort(
      (a, b) => b.path.length - a.path.length,
    );
    toggleMark(nodes[0] ?? (pointerInMap() ? null : selection()));
  }
  const frame = signal(
    { width: 700, height: 520 },
    { equals: (a, b) => a.width === b.width && a.height === b.height },
  );
  const zoom = signal(1);
  const cameraScale = createAnimatedValue(1);
  const cameraX = createAnimatedValue(0);
  const cameraY = createAnimatedValue(0);
  const boundedScale = cameraScale.interpolate({
    inputRange: [1, 8],
    outputRange: [1, 8],
  });
  const cameraTransform = computed(() => {
    const maxX = boundedScale.sub(1).mul(frame().width / 2);
    const maxY = boundedScale.sub(1).mul(frame().height / 2);
    return [
      {
        translateX: cameraX
          .div(maxX.add(0.001))
          .interpolate({ inputRange: [-1, 1], outputRange: [-1, 1] })
          .mul(maxX),
      },
      {
        translateY: cameraY
          .div(maxY.add(0.001))
          .interpolate({ inputRange: [-1, 1], outputRange: [-1, 1] })
          .mul(maxY),
      },
      { scale: boundedScale },
    ];
  });
  const detailLevels = computed(() =>
    Math.max(levels(), zoom() >= 1.8 ? 3 : 1),
  );
  const listing = signal<DirectoryView | null>(null);
  const directoryPath = signal("");
  const page = signal(0);
  const browseBusy = signal(false);
  let viewGeneration = 0;
  let loadedViewKey = "";
  function viewParameters(
    id: string | undefined,
    folder: string,
    offset = page(),
  ) {
    return {
      id,
      path: folder,
      offset,
      query: query(),
      hidden: hidden(),
      metric: metric(),
      levels: detailLevels(),
      fallback: true,
    };
  }
  const entrance = createAnimatedValue(0);
  const sweep = createAnimatedValue(0);
  const panelReveal = createAnimatedValue(1);
  effect(() => {
    if (reduceMotion()) entrance.set(1);
    else void entrance.timing(1, { duration: 680, easing: [0.16, 1, 0.3, 1] });
  });
  effect(() => {
    panel();
    mode();
    if (reduceMotion()) {
      panelReveal.set(1);
      return;
    }
    panelReveal.set(0);
    void panelReveal.timing(1, { duration: 220, easing: [0.16, 1, 0.3, 1] });
  });
  effect(() => {
    if (!busy() || reduceMotion()) {
      sweep.set(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(sweep, { toValue: 1, duration: 1700, easing: "linear" }),
    );
    void loop.start();
    cleanup(() => loop.stop());
  });
  /** Checks, downloads and installs an update, recording each outcome for the smoke test. */
  async function scriptedUpdate() {
    const version = updater.shellInfo().version ?? "";
    const record = (outcome: string, text: string) =>
      scanner.recordUpdate?.(outcome, text, version).catch(() => {});
    try {
      // NSH refuses a second check while the one at startup still runs.
      await startupCheck;
      const update = await updater.checkForUpdate();
      if (!update) return void (await record("current", "Disktree is up to date."));
      await record("available", update.version);
      if (!update.canInstall)
        return void (await record("failed", `Download the update from ${update.url}`));
      await updater.downloadUpdate();
      await updater.installAndRestart();
    } catch (error) {
      await record("failed", error instanceof Error ? error.message : String(error));
    }
  }
  /** Commands for unattended smoke tests: `wait <ms>`, `key mod+r`, `update`, `quit`. */
  async function runScript() {
    const script = (await scanner.uiScript?.().catch(() => "")) ?? "";
    const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
    for (const command of script.split(";").map((c) => c.trim()).filter(Boolean)) {
      const [name, arg] = command.split(/\s+/);
      if (name === "wait") await sleep(Number(arg) || 0);
      else if (name === "key" && (arg === "mod+r" || arg === "cmd+r")) {
        while (busy()) await sleep(50);
        void scan();
      } else if (name === "update" || name === "update-auto") {
        await scriptedUpdate();
      } else if (name === "quit") {
        Application.quit();
        return;
      } else console.warn(`Unknown DISKTREE_UI_SCRIPT command: ${command}`);
    }
  }
  let generation = 0;
  async function scan(target = path()) {
    if (busy()) return;
    const run = ++generation;
    ++viewGeneration;
    browseBusy.set(false);
    busy.set(true);
    message.set("Scanning… large folders may take a moment.");
    try {
      const data: Snapshot = await scanWithProgress(target);
      if (run !== generation) return;
      batch(() => {
        loadedViewKey = "";
        listing.set(null);
        snapshot.set(data);
        current.set(data.root);
        selection.set(data.root);
        marked.set([]);
        failures.set(new Map());
        suggestions.set(null);
        path.set(data.root.path);
        directoryPath.set(data.root.path);
        page.set(0);
        query.set("");
      });
      message.set(
        data.errorCount || data.errors.length
          ? `${data.errorCount || data.errors.length} unreadable or skipped paths. Scan totals exclude these items.`
          : "Scan complete · symbolic links and other volumes are not followed.",
      );
      void suggest();
    } catch (error) {
      message.set(
        `${error instanceof Error ? error.message : error}. Restart the app and try again.`,
      );
    } finally {
      busy.set(false);
    }
  }
  function enter(node: DiskNode) {
    if (busy() || browseBusy()) return;
    if (node.aggregate) {
      message.set(
        "Use the directory list and page controls to explore the remaining items.",
      );
      return;
    }
    selection.set(node);
    if (node.directory)
      batch(() => {
        directoryPath.set(node.path);
        page.set(0);
        query.set("");
      });
  }
  function contextMenu(node: DiskNode, point: { x: number; y: number }) {
    const isMarked = marked().some((n) => n.path === node.path);
    void Menu.popup(
      [
        {
          label: "Show details",
          disabled: !!node.aggregate,
          onSelect: () => selection.set(node),
        },
        {
          label: "Open folder",
          disabled: !node.directory,
          onSelect: () => enter(node),
        },
        {
          label: isMarked ? "Unmark" : "Mark for removal",
          disabled: !!node.aggregate || busy(),
          onSelect: () => toggleMark(node),
        },
        {
          label: "Show selected (" + marked().length + ")",
          disabled: !marked().length,
          onSelect: () => panel.set("selected"),
        },
      ],
      point,
    );
  }
  function selectOrEnter(node: DiskNode) {
    Keyboard.dismiss();
    if (busy() || browseBusy()) return;
    if (node.aggregate || (selection()?.path === node.path && node.directory))
      enter(node);
    else selection.set(node);
  }
  effect(() => {
    const data = snapshot();
    const folder = directoryPath();
    const parameters = viewParameters(data?.id, folder);
    const key = JSON.stringify(parameters);
    if (busy() || !data || !folder || key === loadedViewKey) return;
    const run = ++viewGeneration;
    browseBusy.set(true);
    void scanner
      .view(parameters)
      .then((result: DirectoryView) => {
        if (run !== viewGeneration) return;
        loadedViewKey = JSON.stringify({
          ...parameters,
          path: result.node.path,
          offset: result.offset,
        });
        batch(() => {
          listing.set(result);
          listingMetric.set(parameters.metric);
          const previous = current()?.path;
          current.set(result.node);
          if (previous !== result.node.path || selection()?.path === previous)
            selection.set(result.node);
          path.set(result.node.path);
          directoryPath.set(result.node.path);
          page.set(result.offset);
          browseBusy.set(false);
        });
      })
      .catch((error) => {
        if (run === viewGeneration) {
          browseBusy.set(false);
          message.set(String(error));
        }
      });
  });
  function up() {
    if (busy() || browseBusy()) return;
    const folder = current()?.path;
    if (!folder || folder === "/") return;
    const ancestors = listing()?.ancestors || [];
    if (ancestors.length > 1) enter(ancestors[ancestors.length - 2]);
    else void scan(folder.slice(0, folder.lastIndexOf("/")) || "/");
  }
  function toggleMark(node: DiskNode | null) {
    if (
      !node ||
      node.aggregate ||
      node.path === snapshot()?.root.path ||
      busy() ||
      browseBusy()
    )
      return;
    if (marked().some((n) => n.path === node.path)) {
      batch(() => {
        marked.set(marked().filter((n) => n.path !== node.path));
        if (failures().has(node.path))
          failures.update((f) => {
            const next = new Map(f);
            next.delete(node.path);
            return next;
          });
      });
      return;
    }
    if (marked().some((n) => node.path.startsWith(n.path + "/"))) {
      message.set("A parent folder is already marked.");
      return;
    }
    marked.set([
      ...marked().filter((n) => !n.path.startsWith(node.path + "/")),
      node,
    ]);
  }

  const children = computed(() => listing()?.children || []);
  const tiles = computed(() =>
    mosaic(
      listing()?.map || [],
      frame().width,
      frame().height,
      listingMetric(),
      detailLevels(),
      zoom(),
    ),
  );
  let previousTiles: ReturnType<typeof mosaic> = [];
  effect(() => {
    const next = tiles();
    const changed =
      next.length !== previousTiles.length ||
      next.some((tile, i) => {
        const old = previousTiles[i];
        return (
          !old ||
          tile.node.path !== old.node.path ||
          tile.x !== old.x ||
          tile.y !== old.y ||
          tile.width !== old.width ||
          tile.height !== old.height
        );
      });
    previousTiles = next;
    if (changed && !reduceMotion()) {
      // Animate the commit that changes the keyed tiles. Native layout handles
      // positions/sizes; no JS frame loop or idle animation is needed.
      LayoutAnimation.configureNext({
        duration: 320,
        create: { type: "easeOut", property: "opacity" },
        update: { type: "easeInEaseOut" },
        delete: { type: "easeOut", property: "opacity", duration: 160 },
      });
    }
  });
  const crumbs = computed(() => {
    const parts = path().split("/").filter(Boolean);
    return [
      { name: "/", path: "/" },
      ...parts.map((name: string, i: number) => ({
        name,
        path: "/" + parts.slice(0, i + 1).join("/"),
      })),
    ];
  });
  const collapsedCrumbs = computed(() =>
    collapseBreadcrumbs(crumbs(), crumbViewport()),
  );
  async function showBreadcrumbs() {
    const anchor = await breadcrumbOverflow?.measure();
    await Menu.popup(
      collapsedCrumbs().hidden.map((crumb) => ({
        label: crumb.path,
        enabled: !busy() && !browseBusy(),
        onSelect: () => navigate(crumb.path),
      })),
      anchor
        ? {
            x: anchor.pagePosition.x,
            y: anchor.pagePosition.y + anchor.bounds.size.height + 4,
          }
        : undefined,
    );
  }
  function navigate(target: string) {
    if (busy() || browseBusy()) return;
    const node = listing()?.ancestors.find((n) => n.path === target);
    if (node) enter(node);
    else void scan(target);
  }
  function changePage(offset: number) {
    page.set(Math.max(0, offset));
  }
  function zoomMap(scale: number) {
    const next = Math.max(1, Math.min(8, scale));
    zoom.set(next);
    if (reduceMotion()) cameraScale.set(next);
    else
      void cameraScale.timing(next, {
        duration: 220,
        easing: [0.16, 1, 0.3, 1],
      });
    if (next === 1) {
      cameraX.set(0);
      cameraY.set(0);
    }
  }
  function endPinch(scale: number) {
    const next = Math.max(1, Math.min(8, scale));
    cameraScale.set(next);
    zoom.set(next);
    if (next === 1) {
      cameraX.set(0);
      cameraY.set(0);
    }
  }
  effect(() => {
    directoryPath();
    page();
    metric();
    hovered.set(new Map());
    zoom.set(1);
    cameraScale.set(1);
    cameraX.set(0);
    cameraY.set(0);
  });
  async function commit() {
    if (
      busy() ||
      browseBusy() ||
      (removal() !== "empty" && (!snapshot() || !marked().length))
    )
      return;
    ++viewGeneration;
    busy.set(true);
    let outcome = "";
    removalProgress.set({
      percent: 0,
      items: 0,
      totalItems: marked().length,
    });
    const progressToken = "remove-" + Date.now();
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function pollRemoval(): Promise<void> {
      try {
        const progress = await scanner.removalProgress(progressToken);
        if (active && progress) removalProgress.set(progress);
      } catch {
        /* The operation reports its own errors. */
      }
      if (active) timer = setTimeout(() => void pollRemoval(), 200);
    }
    timer = setTimeout(() => void pollRemoval(), 200);
    try {
      const mode = removal();
      const result = await scanner.remove(
        mode,
        snapshot()?.id,
        marked().map((n) => n.path),
        progressToken,
      );
      outcome =
        (result.failed?.length ? "" : result.error) ||
        (mode === "empty"
          ? "Trash emptied."
          : `${Array.isArray(result.completed) ? result.completed.length : 0} items ${mode === "delete" ? "permanently deleted" : "moved to Trash"}${result.failed?.length ? ` · ${result.failed.length} could not be removed` : ""}.`);
      const completed: string[] = Array.isArray(result.completed)
        ? result.completed
        : [];
      const removed = (node: DiskNode) =>
        completed.some((p) => node.path === p || node.path.startsWith(p + "/"));
      batch(() => {
        const selected = selection();
        if (selected && removed(selected)) selection.set(current());
        if (result.snapshot && snapshot())
          snapshot.set({ ...snapshot()!, ...result.snapshot });
        loadedViewKey = "";
        marked.set(marked().filter((n) => !removed(n)));
        failures.set(new Map((result.failed || []).map((f) => [f.path, f.error])));
        hovered.set(new Map());
      });
      if (result.warning) outcome += ` ${result.warning}`;
      void suggest();
      message.set(outcome);
    } catch (error) {
      message.set(
        outcome
          ? `${outcome} Refresh failed: ${String(error)}. Scan again to update disk usage.`
          : String(error),
      );
    } finally {
      active = false;
      clearTimeout(timer);
      removalProgress.set(null);
      busy.set(false);
    }
  }
  keymap.bind(
    {
      "mod+plus": () => mode() === "explore" && zoomMap(zoom() * 1.5),
      "mod+minus": () => mode() === "explore" && zoomMap(zoom() / 1.5),
      "mod+0": () => mode() === "explore" && zoomMap(1),
      "alt+up": () => {
        if (mode() === "explore") up();
      },
      enter: () => {
        if (mode() === "explore" && selection()) enter(selection()!);
      },
      space: () => {
        if (mode() === "explore") markAtPointer();
      },
      "mod+r": () => {
        void scan();
      },
      "mod+1": () => mode.set("clean"),
      "mod+2": () => mode.set("explore"),
      down: () => {
        if (mode() !== "explore") return;
        const list = children();
        const i = list.findIndex((n) => n.path === selection()?.path);
        if (list.length) selection.set(list[Math.min(i + 1, list.length - 1)]);
      },
      up: () => {
        if (mode() !== "explore") return;
        const list = children();
        const i = list.findIndex((n) => n.path === selection()?.path);
        if (list.length) selection.set(list[Math.max(i - 1, 0)]);
      },
    },
    { when: "notEditing" },
  );
  keymap.bind(
    "escape",
    () => {
      if (rulesOpen()) return void rulesOpen.set(false);
      if (!busy()) {
        if (optionsOpen()) optionsOpen.set(false);
        else if (mode() === "explore") selection.set(current());
        editingPath.set(false);
        filterField?.blur();
      }
    },
    { when: "always" },
  );
  // Start the request during initialization so the first frame is already scanning.
  void scan();
  const startupCheck = updater
    .checkForUpdate()
    .then((update) => {
      updateAvailable.set(!!update);
    })
    .catch(() => {});
  void runScript();
  const scanTotal = () => snapshot()?.root.size || 0;
  const isMarked = (node: DiskNode) =>
    marked().some((n) => n.path === node.path || node.path.startsWith(n.path + "/"));
  return (
    <View class="flex-1 bg-background" style={{ opacity: entrance }}>
      <View
        desktop={{ windowDrag: true }}
        testID="titlebar"
        class="h-[52px] flex-row items-center gap-3 border-b border-border bg-sidebar"
        style={{
          paddingLeft: Math.max(16, (desktopAvailable ? titleBar().left : 0) + 8),
          paddingRight: Math.max(12, (desktopAvailable ? titleBar().right : 0) + 8),
        }}
      >
        <View class="flex-row items-center gap-2">
          <AppMark />
          <Text class="text-sm font-semibold text-foreground">Disktree</Text>
        </View>
        <View class="w-2" />
        <Tabs
          label="View"
          value={mode()}
          change={(m) => mode.set(m)}
          items={[
            { key: "clean", label: "Clean up", icon: Sparkles },
            { key: "explore", label: "Explore", icon: ChartTreemap },
          ]}
        />
        <View class="flex-1" />
        <If when={!editingPath()}>
          <View
            desktop={{ windowDrag: false }}
            role="button"
            accessibilityLabel="Change folder"
            accessibilityState={{ disabled: busy() }}
            onPress={() => {
              draftPath.set(path());
              editingPath.set(true);
            }}
            class="h-8 max-w-[360px] flex-row items-center gap-2 rounded-(--radius-control) border border-border px-2.5 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Icon icon={Folder} size={14} strokeWidth={1.75} class="text-muted-foreground" />
            <Text class="font-mono text-xs text-foreground" style={{ numberOfLines: 1, textOverflow: "ellipsis-middle", flexShrink: 1 }}>
              {path() ? shortPath(path()) : "Choose a folder"}
            </Text>
          </View>
        </If>
        <If when={editingPath()}>
          <Input
            label="Folder path"
            mono
            autoFocus
            class="w-[360px]"
            value={draftPath()}
            change={(v) => draftPath.set(v)}
            submit={() => {
              editingPath.set(false);
              void scan(draftPath());
            }}
          />
        </If>
        <IconButton
          icon={Refresh}
          label="Scan folder"
          shortcut="⌘R"
          disabled={busy()}
          action={() => {
            const target = editingPath() ? draftPath() : path();
            editingPath.set(false);
            void scan(target);
          }}
        />
        <OptionsMenu
          open={optionsOpen()}
          change={(open) => optionsOpen.set(open)}
          trigger={<IconButton icon={Dots} label="View options" action={() => optionsOpen.set(true)} />}
        >
          <MenuItem
            label="Show hidden files"
            checked={hidden()}
            action={() =>
              batch(() => {
                hidden.update((v) => !v);
                page.set(0);
              })
            }
          />
          <Each of={[1, 2, 3]}>
            {(n) => (
              <MenuItem
                label={n() + " level" + (n() === 1 ? "" : "s") + " in the map"}
                checked={levels() === n()}
                action={() => levels.set(n())}
              />
            )}
          </Each>
          <MenuItem label="Cleanup rules…" action={() => rulesOpen.set(true)} />
          <MenuItem label="Empty Trash…" disabled={busy() || browseBusy()} action={() => void confirmRemoval("empty")} />
          <MenuItem label="Check for updates…" action={showUpdates} />
        </OptionsMenu>
      </View>
      <View class={`h-0.5 overflow-hidden ${busy() ? "bg-secondary" : ""}`}>
        <If when={busy()}>
          <View
            class="h-0.5 bg-primary"
            style={{
              width: reduceMotion() ? "100%" : "28%",
              transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-300, 1500] }) }],
            }}
          />
        </If>
      </View>
      <View class="flex-1 flex-row" style={{ minHeight: 150 }}>
        <View class="flex-1">
          <If when={mode() === "clean"}>
            <CleanupView
              result={suggestions()}
              searching={searching()}
              scanned={!!snapshot()}
              scanning={busy() && !!scanProgress()}
              root={snapshot()?.root.path || path()}
              rules={rules()}
              selected={isMarked}
              select={select}
              reveal={reveal}
              refresh={() => void suggest()}
              editRules={() => rulesOpen.set(true)}
            />
          </If>
          <If when={mode() === "explore"}>
            <View class="flex-1 gap-2 p-3">
              <View class="h-8 flex-row items-center gap-2">
                <View
                  desktop={{ windowDrag: false }}
                  class="flex-1 flex-row items-center overflow-hidden"
                  style={{ minWidth: 80 }}
                  onLayout={(e) => crumbViewport.set(e.bounds.size.width)}
                  testID="breadcrumbs"
                >
                  <Crumb label="/" target="/" current={path() === "/"} busy={busy() || browseBusy()} go={navigate} />
                  <If when={collapsedCrumbs().hidden.length > 0}>
                    <Icon icon={ChevronRight} size={12} class="text-muted-foreground" />
                    <View
                      ref={(node) => {
                        breadcrumbOverflow = node;
                      }}
                      role="button"
                      accessibilityLabel="Show hidden path segments"
                      onPress={() => void showBreadcrumbs()}
                      class="rounded-sm px-1.5 py-1 hover:bg-accent"
                    >
                      <Text class="text-xs text-muted-foreground">…</Text>
                    </View>
                  </If>
                  <Each of={collapsedCrumbs().tail}>
                    {(n) => (
                      <View class="flex-row items-center" style={{ flexShrink: 1, minWidth: 0 }}>
                        <Icon icon={ChevronRight} size={12} class="text-muted-foreground" />
                        <Crumb
                          label={n().name}
                          target={n().path}
                          current={n().path === current()?.path}
                          busy={busy() || browseBusy()}
                          go={navigate}
                        />
                      </View>
                    )}
                  </Each>
                </View>
                <IconButton
                  icon={FolderUp}
                  label="Parent folder"
                  shortcut="⌥↑"
                  disabled={busy() || browseBusy() || current()?.path === "/"}
                  action={up}
                />
                <Tabs
                  label="Measure"
                  value={metric()}
                  change={(value) =>
                    batch(() => {
                      metric.set(value);
                      page.set(0);
                    })
                  }
                  items={[
                    { key: "size", label: "Disk size" },
                    { key: "apparent", label: "Apparent" },
                    { key: "files", label: "Files" },
                  ]}
                />
                <Input
                  label="Filter names"
                  placeholder="Filter"
                  size="sm"
                  class="w-36"
                  ref={(node) => {
                    filterField = node;
                  }}
                  value={query()}
                  change={(v) =>
                    batch(() => {
                      query.set(v);
                      page.set(0);
                    })
                  }
                />
              </View>
              <View
                testID="treemap"
                class="flex-1 overflow-hidden rounded-(--radius) border border-border bg-canvas"
                onMouseEnter={() => {
                  pointerInMap.set(true);
                  filterField?.blur();
                }}
                onMouseLeave={() => {
                  pointerInMap.set(false);
                  hovered.set(new Map());
                }}
                pinch={{ scale: cameraScale }}
                pan={{ x: cameraX, y: cameraY }}
                onPinchEnd={() => {
                  void cameraScale.getValue().then(endPinch);
                }}
                onLayout={(e) => frame.set({ width: e.bounds.size.width, height: e.bounds.size.height })}
              >
                <View style={{ width: frame().width, height: frame().height, transform: cameraTransform() }}>
                  <Each of={tiles()} key={(tile) => tile.node.path}>
                    {(tile) => (
                      <MapTile
                        tile={tile()}
                        selected={selection()?.path === tile().node.path}
                        marked={isMarked(tile().node)}
                        metric={listingMetric()}
                        levels={detailLevels()}
                        zoom={zoom()}
                        hover={() => hoverNode(tile().node, true)}
                        leave={() => hoverNode(tile().node, false)}
                        choose={() => selectOrEnter(tile().node)}
                        open={() => enter(tile().node)}
                        context={(e) => contextMenu(tile().node, e.pagePosition)}
                      />
                    )}
                  </Each>
                </View>
                <If when={!tiles().length}>
                  <View class="absolute inset-0" style={{ pointerEvents: "none" }}>
                    <EmptyMap progress={scanProgress()} seconds={scanSeconds()} />
                  </View>
                </If>
              </View>
              <View class="h-5 flex-row items-center">
                <SizeLegend />
                <View class="flex-1" />
                <Text class="font-mono text-[11px] text-muted-foreground">
                  {current() ? `${formatSize(current()!.size)} · ${current()!.files.toLocaleString()} files` : ""}
                  {browseBusy() ? " · Loading…" : ""}
                </Text>
              </View>
            </View>
          </If>
        </View>
        <View class="w-[340px] border-l border-border bg-sidebar" style={{ flexShrink: 0 }}>
          <If when={mode() === "explore"}>
            <Tabs
              label="Panel"
              look="underline"
              value={panel()}
              change={(p) => panel.set(p === "selected" ? "selected" : "details")}
              items={[
                { key: "details", label: "Details" },
                { key: "selected", label: "Selected", count: marked().length },
              ]}
            />
          </If>
          <View
            class="flex-1"
            style={{
              opacity: panelReveal,
              transform: [{ translateX: panelReveal.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
            }}
          >
            <If when={mode() === "explore" && panel() === "details"}>
              <Inspector
                selection={selection()}
                current={current()}
                listing={listing()}
                scanTotal={scanTotal()}
                metric={listingMetric()}
                marked={isMarked}
                busy={busy() || browseBusy()}
                query={query()}
                page={page()}
                back={() => selection.set(current())}
                open={enter}
                toggleMark={toggleMark}
                choose={selectOrEnter}
                hover={hoverNode}
                context={contextMenu}
                changePage={changePage}
              />
            </If>
            <If when={mode() === "clean" || panel() === "selected"}>
              <SelectionPanel
                items={marked()}
                failures={failures()}
                busy={busy() || browseBusy()}
                progress={removalStatus()}
                remove={(node) => select([node], false)}
                clear={clearMarked}
                clearFailed={() => {
                  const failed = failures();
                  batch(() => {
                    marked.set(marked().filter((n) => !failed.has(n.path)));
                    failures.set(new Map());
                  });
                }}
                trash={() => void confirmRemoval("trash")}
                erase={() => void confirmRemoval("delete")}
                show={reveal}
              />
            </If>
          </View>
        </View>
      </View>
      <View testID="statusbar" class="h-7 flex-row items-center gap-3 border-t border-border bg-sidebar px-3" style={{ flexShrink: 0 }}>
        <If when={updateAvailable()}>
          <Button label="Update available" size="sm" variant="ghost" action={showUpdates} />
        </If>
        <If when={scanProgress()}>
          <View testID="scan-progress" class="flex-1 flex-row items-center gap-3">
            <Text class="text-[11px] text-primary">Scanning folders · ~{scanProgress()!.percent}%</Text>
            <Text class="flex-1 font-mono text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
              {scanProgress()!.directories.toLocaleString()} folders · {scanProgress()!.files.toLocaleString()} files ·{" "}
              {formatSize(scanProgress()!.bytes)} · {scanSeconds()}s
            </Text>
          </View>
        </If>
        <If when={removalProgress()}>
          <Text class="flex-1 font-mono text-[11px] text-muted-foreground">{removalStatus()}</Text>
        </If>
        <If when={!scanProgress() && !removalProgress()}>
          <Text class="flex-1 text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
            {message()}
          </Text>
        </If>
        <If when={!!snapshot()}>
          <View class="flex-row items-center gap-2">
            <Text class="font-mono text-[11px] text-muted-foreground">{formatSize(snapshot()!.free)} free</Text>
            <View class="w-20">
              <SizeBar fraction={1 - snapshot()!.free / (snapshot()!.total || 1)} tone="muted" height={1} />
            </View>
          </View>
        </If>
      </View>
      <RulesSheet open={rulesOpen()} change={(open) => rulesOpen.set(open)} rules={rules()} update={updateRules} />
    </View>
  );
}

/** One breadcrumb: a folder on the way to the open one. */
function Crumb(p: { label: string; target: string; current: boolean; busy?: boolean; go: (path: string) => void }) {
  return (
    <View
      desktop={{ windowDrag: false }}
      role="button"
      accessibilityLabel={`Go to ${p.target}`}
      accessibilityState={{ disabled: p.current || p.busy }}
      onPress={() => {
        if (!p.current) p.go(p.target);
      }}
      class="rounded-sm px-1.5 py-1 hover:bg-accent"
      style={{ flexShrink: 1, minWidth: 0 }}
    >
      <Text
        class={`text-xs ${p.current ? "font-medium text-foreground" : "text-muted-foreground"}`}
        style={{ numberOfLines: 1, textOverflow: "ellipsis-middle", maxWidth: 180 }}
      >
        {p.label}
      </Text>
    </View>
  );
}
