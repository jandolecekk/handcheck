import { spawn } from "node:child_process";

/**
 * The program that opens an address. None of them goes through a shell, so nothing in the address can run.
 * @param {string} url
 * @param {NodeJS.Platform} platform
 * @returns {[command: string, args: string[]]}
 */
export function browserCommand(url, platform) {
  if (platform === "darwin") return ["open", [url]];
  if (platform === "win32") return ["rundll32", ["url.dll,FileProtocolHandler", url]];
  return ["xdg-open", [url]];
}

/** Opens the default browser and does not wait for it. @param {string} url @param {() => void} onFailure */
export function openBrowser(url, onFailure) {
  const [command, args] = browserCommand(url, process.platform);
  const child = spawn(command, args, { stdio: "ignore", detached: true, windowsHide: true });
  child.once("error", onFailure);
  child.once("exit", (code) => {
    if (code) onFailure();
  });
  child.unref();
}
