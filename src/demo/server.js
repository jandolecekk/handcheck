import { readFile } from "node:fs/promises";
import http from "node:http";

const APP = new URL("./app/", import.meta.url);

/** @type {Record<string, [file: string, type: string]>} */
const ROUTES = {
  "/": ["index.html", "text/html"],
  "/before": ["before.html", "text/html"],
  "/style.css": ["style.css", "text/css"],
  "/before.css": ["before.css", "text/css"],
  "/app.js": ["app.js", "text/javascript"],
  "/before.js": ["before.js", "text/javascript"],
  "/plants.js": ["plants.js", "text/javascript"],
  "/sill.js": ["sill.js", "text/javascript"],
  "/strings.js": ["strings.js", "text/javascript"],
  "/favicon.svg": ["favicon.svg", "image/svg+xml"],
};

const HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

/** The planted bug and what the made-up agent puts in its place. */
const BUG = "ahead > 0 ? Math.min(plant.every, WEEK) : plant.every";
const REPAIR = "plant.every";

/**
 * Serves the made-up app on a free port of this computer.
 * @param {"en" | "cs"} lang
 * @returns {Promise<{ address: string, repair: () => void, close: () => Promise<void> }>}
 */
export async function serveApp(lang) {
  let repaired = false;
  const server = http.createServer(async (request, response) => {
    const route = ROUTES[(request.url ?? "/").split("?")[0]];
    if (!route || (request.method !== "GET" && request.method !== "HEAD")) {
      response.writeHead(route ? 405 : 404, HEADERS).end();
      return;
    }
    const [file, type] = route;
    try {
      let body = await readFile(new URL(file, APP), "utf8");
      if (type === "text/html") body = body.replace('<html lang="en">', `<html lang="${lang}">`);
      if (file === "sill.js" && repaired) body = body.replace(BUG, REPAIR);
      response.writeHead(200, { ...HEADERS, "Content-Type": `${type}; charset=utf-8` }).end(body);
    } catch {
      response.writeHead(500, HEADERS).end();
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(undefined));
  });
  const { port } = /** @type {import("node:net").AddressInfo} */ (server.address());

  return {
    address: `http://127.0.0.1:${port}`,
    /** From now on the app is served without the planted bug. The file keeps it for the next demo. */
    repair: () => void (repaired = true),
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
