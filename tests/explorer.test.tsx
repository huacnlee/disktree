import { expect, open, test } from "nsh/test";

test("browse, filter, and remove items from Cleanup", async () => {
  const app = await open("./ExplorerHarness.tsx", { width: 1280, height: 850 });
  app.onDialog((dialog) => (dialog.title === "Permanently delete?" ? "Delete" : "Cancel"));
  await app.press("label:Explore");
  await app.waitFor("label:Select Projects");
  await app.press("label:Select Projects");
  await app.press("label:Open folder");
  await app.waitFor("label:Select main.ts");
  await app.press("label:Parent folder");
  await app.waitFor("label:Select notes.pdf");
  await app.press("label:View options");
  await app.press("label:Empty Trash…");
  await app.waitUntil(() => app.dialogs().length === 1);
  expect(app.dialogs()[0]).toMatchObject({ title: "Empty the system Trash?" });
  await app.press("label:Select notes.pdf");
  await app.press("label:Mark");
  await app.press("label:Selected");
  await app.waitFor("label:Remove notes.pdf from cleanup");
  await app.press("label:Delete permanently");
  await app.waitFor("label:Remove notes.pdf from cleanup", { state: "gone" });
  await app.press("label:Details");
  await app.waitFor("label:Select recording.mov");
  expect(app.shows("label:Select notes.pdf")).toBe(false);
  await app.type("label:Filter names", "record");
  await app.waitUntil(() => !app.shows("label:Select Projects"));
  expect(app.shows("label:Select recording.mov")).toBe(true);
});

test("items that cannot be removed stay listed and can be cleared", async () => {
  const app = await open("./ExplorerHarness.tsx", { width: 1280, height: 850 });
  app.onDialog(() => "Delete");
  await app.press("label:Explore");
  await app.waitFor("label:Select recording.mov");
  await app.press("label:Select recording.mov");
  await app.press("label:Mark");
  await app.press("label:Selected");
  await app.press("label:Delete permanently");
  await app.waitFor("text:Permission denied");
  await app.waitFor("text:0 items permanently deleted · 1 could not be removed.");
  await app.waitFor("text:1 could not be removed");
  await app.press("label:Remove failed");
  await app.waitFor("text:Nothing to clean up yet");
  await app.press("label:Details");
  await app.press("label:Mark");
  await app.press("label:Selected");
  await app.press("label:Clear all");
  await app.waitFor("text:Nothing to clean up yet");
});

test("recommendations are the main view and a user rule adds to them", async () => {
  const app = await open("./ExplorerHarness.tsx", { width: 1280, height: 850 });
  await app.waitFor("text:Nothing to clean up here");
  await app.press("label:Rules");
  await app.waitFor("label:Use rule Unused node_modules");
  await app.type("label:Rule pattern", "*.pdf");
  await app.press("label:Add rule");
  await app.waitFor("label:Delete rule *.pdf");
  await app.press("label:Close rules");
  await app.waitFor("label:Select *.pdf");
  await app.press("label:Select *.pdf");
  await app.waitFor("label:Remove notes.pdf from cleanup");
  await app.press("label:Select *.pdf");
  await app.waitFor("label:Remove notes.pdf from cleanup", { state: "gone" });
  await app.press("label:Select all");
  await app.waitFor("label:Remove notes.pdf from cleanup");
  await app.press("label:Rules");
  await app.press("label:Use rule *.pdf");
  await app.press("label:Delete rule *.pdf");
  await app.waitFor("label:Use rule *.pdf", { state: "gone" });
  await app.press("label:Close rules");
  await app.waitFor("label:Select *.pdf", { state: "gone" });
});

test("desktop shortcuts browse, mark and return to contents", async () => {
  const app = await open("./ExplorerHarness.tsx", {
    width: 1280,
    height: 850,
    platform: "macos",
  });
  expect(app.window("main").state()).toMatchObject({
    visible: true,
    minimized: false,
  });
  await app.keyboard.press("mod+2");
  await app.waitFor("label:Select Projects");
  for (const label of ["Files", "Apparent", "Disk size"]) {
    await app.press("label:" + label);
    await app.waitFor("label:Select Projects");
    expect(app.enabled("label:Scan folder")).toBe(true);
  }
  await app.keyboard.press("down");
  await app.waitFor("label:Back to contents");
  await app.keyboard.press("space");
  await app.waitFor("label:Unmark");
  await app.keyboard.press("enter");
  await app.waitFor("label:Select main.ts");
  await app.keyboard.press("alt+up");
  await app.waitFor("label:Select recording.mov");
  await app.press("label:recording.mov");
  await app.waitFor("label:Back to contents");
  await app.keyboard.press("escape");
  await app.waitFor("label:Select recording.mov");
});

test("rescan reports progress and restores the explorer", async () => {
  const app = await open("./ExplorerHarness.tsx", {
    width: 1280,
    height: 850,
    clock: { time: 0 },
  });
  await app.press("label:Explore");
  await app.waitFor("label:Select Projects");
  await app.press("label:Scan folder");
  await app.waitFor("text:Scanning folders · ~42%");
  await app.waitFor("id:scan-progress", { state: "gone" });
  await app.waitFor("label:Select Projects");
});

test("startup checks silently and the update menu opens the prompt on demand", async () => {
  const calls: string[] = [];
  const app = await open("./ExplorerHarness.tsx", {
    width: 1280,
    height: 850,
    modules: {
      "nsh/updater": {
        checkForUpdate: () => {
          calls.push("check");
          return { version: "0.2.0" };
        },
        downloadUpdate: () => {
          calls.push("download");
        },
        installAndRestart: () => {
          calls.push("install");
        },
        promptForUpdate: () => {
          calls.push("prompt");
        },
      },
    },
  });
  await app.waitFor("label:Update available");
  expect(calls).toEqual(["check"]);
  await app.press("label:View options");
  await app.press("label:Check for updates…");
  await app.waitUntil(() => calls.length >= 2 && calls.at(-1) !== "check" && calls.at(-1) !== "download");
  // Released NSH 0.6.x runners have no built-in prompt: Disktree downloads and installs itself.
  if (calls[1] === "prompt") expect(calls).toEqual(["check", "prompt"]);
  else expect(calls).toEqual(["check", "check", "download", "install"]);
});

test("pressing a recommended row toggles its checkbox", async () => {
  const app = await open("./ExplorerHarness.tsx", { width: 1280, height: 850 });
  await app.waitFor("text:Nothing to clean up here");
  await app.press("label:Rules");
  await app.type("label:Rule pattern", "*.pdf");
  await app.press("label:Add rule");
  await app.press("label:Close rules");
  await app.waitFor("text:3 years ago");
  await app.press("text:3 years ago");
  await app.waitFor("label:Remove notes.pdf from cleanup");
  await app.press("text:3 years ago");
  await app.waitFor("label:Remove notes.pdf from cleanup", { state: "gone" });
  // The row's own buttons keep their action and do not toggle it.
  await app.press("label:Show notes.pdf in Explore");
  await app.waitFor("label:Back to contents");
  await app.press("label:Clean up");
  await app.waitFor("text:Nothing to clean up yet");
});

test("the arrows follow a press on a row, not the filter it was found with", async () => {
  const app = await open("./ExplorerHarness.tsx", { width: 1280, height: 850 });
  await app.press("label:Explore");
  await app.waitFor("label:Select notes.pdf");
  const selected = (name: string) => app.texts().includes("/Volumes/Workspace/" + name);
  await app.type("label:Filter names", "o");
  await app.press("label:Select recording.mov");
  await app.waitUntil(() => selected("recording.mov"));
  await app.keyboard.press("down");
  await app.waitUntil(() => selected("notes.pdf"));
  expect(app.value("label:Filter names")).toBe("o");
});
