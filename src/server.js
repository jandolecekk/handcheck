import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { Refusal } from "./check.js";
import { codeOf } from "./files.js";

/** @import { IncomingMessage, ServerResponse } from "node:http" */
/** @import { AddressInfo } from "node:net" */
/** @import { Check } from "./check.js" */

const HOST = "127.0.0.1";

const HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob:; " +
    "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

/** The page's files and their types. A request can only pick from these. */
const PAGE_FILES = [
  ["/", "index.html", "text/html; charset=utf-8"],
  ["/style.css", "style.css", "text/css; charset=utf-8"],
  ["/app.js", "app.js", "text/javascript; charset=utf-8"],
  ["/i18n.js", "i18n.js", "text/javascript; charset=utf-8"],
  ["/favicon.svg", "favicon.svg", "image/svg+xml"],
];

/** @typedef {{ type: string, body: Buffer }} File */

/** Reads the whole page into memory, so no request ever turns into a path. @param {string} webDir @returns {Map<string, File>} */
function loadPage(webDir) {
  const files = new Map();
  for (const [address, name, type] of PAGE_FILES) files.set(address, { type, body: readFileSync(path.join(webDir, name)) });
  for (const name of listFonts(path.join(webDir, "fonts"))) {
    files.set(`/fonts/${name}`, { type: "font/woff2", body: readFileSync(path.join(webDir, "fonts", name)) });
  }
  return files;
}

/** @param {string} dir */
function listFonts(dir) {
  try {
    return readdirSync(dir).filter((name) => name.endsWith(".woff2"));
  } catch (error) {
    if (codeOf(error) === "ENOENT") return [];
    throw error;
  }
}

/**
 * Serves the page for one open round on this computer only.
 * @param {{ check: Check, webDir: string, port?: number }} options  Without a port the system picks a free one.
 */
export async function startServer({ check, webDir, port = 0 }) {
  const page = loadPage(webDir);
  const key = randomBytes(32).toString("base64url");
  const isKey = keyChecker(key);
  /** @type {Set<string>} */
  const hosts = new Set();

  const server = http.createServer((request, response) => {
    for (const [name, value] of Object.entries(HEADERS)) response.setHeader(name, value);
    handle(request, response).catch((error) => {
      if (error instanceof Refusal) return sendJson(response, error.status, { error: error.message });
      console.error(`handcheck: ${error instanceof Error ? error.message : error}`);
      sendJson(response, 500, { error: "Something failed on this computer. The terminal says more." });
    });
  });

  /** @param {IncomingMessage} request @param {ServerResponse} response */
  async function handle(request, response) {
    const { host = "", origin } = request.headers;
    // Another site can point its own name at this computer; the browser then sends that name here.
    if (!hosts.has(host)) throw new Refusal(403, "This address is not allowed.");
    if (origin !== undefined && !(origin.startsWith("http://") && hosts.has(origin.slice(7)))) {
      throw new Refusal(403, "Requests from other sites are not allowed.");
    }
    const address = (request.url ?? "").split("?")[0];
    if (address.startsWith("/api/")) {
      if (!isKey(request.headers["x-handcheck-key"])) {
        throw new Refusal(403, "The key is missing or wrong. Open the address from the terminal again.");
      }
      throw new Refusal(404, "There is nothing here.");
    }
    const file = page.get(address);
    if (!file || (request.method !== "GET" && request.method !== "HEAD")) throw new Refusal(404, "There is nothing here.");
    sendBytes(response, file.type, file.body);
  }

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, HOST, () => resolve(server.off("error", reject)));
  });
  const { port: actual } = /** @type {AddressInfo} */ (server.address());
  for (const name of [HOST, "localhost"]) {
    hosts.add(`${name}:${actual}`);
    if (actual === 80) hosts.add(name); // Browsers leave the usual port out.
  }

  return {
    /** The address with the key. After "#" it stays in the browser and never gets into a request or a log. */
    url: `http://${HOST}:${actual}/#${key}`,
    close: () => /** @type {Promise<void>} */ (new Promise((resolve) => void server.close(() => resolve()))),
  };
}

/** @param {string} key */
function keyChecker(key) {
  // Hashes have the same length, which the comparison in constant time needs.
  const hash = (/** @type {string} */ value) => createHash("sha256").update(value).digest();
  const expected = hash(key);
  return (/** @type {string | string[] | undefined} */ given) =>
    typeof given === "string" && timingSafeEqual(hash(given), expected);
}

/** @param {ServerResponse} response @param {number} status @param {unknown} body */
function sendJson(response, status, body) {
  response.statusCode = status;
  sendBytes(response, "application/json; charset=utf-8", Buffer.from(JSON.stringify(body)));
}

/** @param {ServerResponse} response @param {string} type @param {Buffer} body */
function sendBytes(response, type, body) {
  response.setHeader("Content-Type", type);
  response.setHeader("Content-Length", body.length);
  response.end(body);
}
