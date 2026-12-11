import { homedir } from "os";

/** The user's home folder, or "" where the platform has none. */
export const home = (() => {
  try {
    return homedir().replace(/\/+$/, "");
  } catch {
    return "";
  }
})();

/** A path with the home folder shown as `~`. */
export const shortPath = (path: string) =>
  home && (path === home || path.startsWith(home + "/")) ? "~" + path.slice(home.length) : path;

/** The folder that holds `path`. */
export const parentOf = (path: string) => path.slice(0, path.lastIndexOf("/")) || "/";
