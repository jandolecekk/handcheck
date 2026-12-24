import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { demoPlan } from "./plan.js";
import { serveApp } from "./server.js";

/**
 * Starts the made-up app and writes a plan for it.
 *
 * The folder stays after `close()`, because the record and the screenshots of the demo end up
 * in it. It is in the system's temporary folder, so the system clears it.
 *
 * @param {{ lang?: "en" | "cs" }} [options]
 * @returns {Promise<{ planPath: string, root: string, close: () => Promise<void> }>}
 */
export async function startDemo({ lang = "en" } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "handcheck-demo-"));
  const app = await serveApp(lang);
  const planPath = path.join(root, "droop.json");
  try {
    await writeFile(planPath, `${JSON.stringify(demoPlan(lang, app.address), null, 2)}\n`);
  } catch (error) {
    await app.close();
    throw error;
  }
  return { planPath, root, close: app.close };
}
