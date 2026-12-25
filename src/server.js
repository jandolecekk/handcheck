import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { Refusal } from "./check.js";
import { codeOf, readPlain } from "./files.js";
import { say } from "./terminal.js";

/** @import { IncomingMessage, ServerResponse } from "node:http" */
/** @import { AddressInfo } from "node:net" */
/** @import { Check } from "./check.js" */
/** @import { Results } from "./types.js" */

const HOST = "127.0.0.1";

const MB = 1024 * 1024;
const MAX_JSON = 64 * 1024;
const MAX_SHOT = 10 * MB;
/** How much of a body that is too big we still read and throw away, so the browser gets to read our answer. */
const MAX_EXTRA = 32 * MB;

/** How long requests still in progress may take once the server is closing, in ms. */
const LAST_CALL = 1000;

const HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob:; " +
    "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

/** The page's files. A request can only pick from these. */
export const PAGE_FILES = [
  "index.html",
  "style.css",
  "favicon.svg",
  "app.js",
  "answers.js",
  "client.js",
  "dom.js",
  "finish.js",
  "i18n.js",
  "note.js",
  "paper.js",
  "shots.js",
  "step.js",
  "ticket.js",
];

/** @type {Record<string, string>} */
const FILE_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

/** @typedef {{ type: string, body: Buffer }} File */

/** Reads the whole page into memory, so no request ever turns into a path. @param {string} webDir @returns {Map<string, File>} */
function loadPage(webDir) {
  const files = new Map();
  for (const name of PAGE_FILES) {
    const file = { type: FILE_TYPES[path.extname(name)], body: readFileSync(path.join(webDir, name)) };
    files.set(name === "index.html" ? "/" : `/${name}`, file);
  }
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
      say(`handcheck: ${error instanceof Error ? error.message : error}`);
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
      return api(request, response, address);
    }
    const file = page.get(address);
    if (!file || (request.method !== "GET" && request.method !== "HEAD")) throw new Refusal(404, "There is nothing here.");
    sendBytes(response, file.type, file.body);
  }

  /** @param {IncomingMessage} request @param {ServerResponse} response @param {string} address */
  async function api(request, response, address) {
    // Step ids and screenshot names have only plain characters, so nothing in an address needs decoding.
    const parts = address.split("/").slice(2);
    const [area, name, shots, shot] = parts;
    const route = `${request.method} ${area} ${parts.length}`;

    if (route === "GET session 1") return sendJson(response, 200, check.session());
    if (route === "PUT answers 2") {
      const input = await readJson(request);
      return sendJson(response, 200, { answer: check.setAnswer(name, input) });
    }
    if (route === "PUT comment 1") {
      const input = await readJson(request);
      return sendJson(response, 200, { comment: check.setComment(input) });
    }
    if (route === "POST answers 3" && shots === "shots") {
      const bytes = await readBody(request, MAX_SHOT, "The screenshot is bigger than 10 MB.");
      return sendJson(response, 200, check.addShot(name, bytes));
    }
    if (route === "DELETE answers 4" && shots === "shots") {
      return sendJson(response, 200, { answer: check.removeShot(name, shot) });
    }
    if (route === "GET shots 2") {
      const { file, type } = check.findShot(name);
      return sendBytes(response, type, readShot(file));
    }
    if (route === "POST send 1") {
      const results = check.send();
      // Only when the answer is out may the process end. "close" also comes when the page is already gone.
      response.once("close", () => {
        close();
        announce(results);
      });
      response.setHeader("Connection", "close");
      return sendJson(response, 200, { results });
    }
    throw new Refusal(404, "There is nothing here.");
  }

  /** @type {(results: Results) => void} */
  let announce = () => {};
  /** @type {Promise<Results>} */
  const sent = new Promise((resolve) => (announce = resolve));

  /** @type {Promise<void> | undefined} */
  let closed;
  function close() {
    closed ??= new Promise((resolve) => {
      // A browser keeps its connections open for later, so waiting for it to leave could take forever.
      const timer = setTimeout(() => server.closeAllConnections(), LAST_CALL);
      server.close(() => {
        clearTimeout(timer);
        resolve();
      });
      server.closeIdleConnections();
    });
    return closed;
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
    /** Resolves with the results once the person has sent them and the page has got its answer. */
    sent,
    close,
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

/** @param {string} file */
function readShot(file) {
  try {
    return readPlain(file, MAX_SHOT);
  } catch (error) {
    if (codeOf(error) === "ENOENT") throw new Refusal(404, "The file with this screenshot is gone.");
    throw error;
  }
}

/** @param {IncomingMessage} request @returns {Promise<unknown>} */
async function readJson(request) {
  const type = request.headers["content-type"]?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") throw new Refusal(415, "The request must be JSON.");
  const body = await readBody(request, MAX_JSON, "The request is bigger than 64 KB.");
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw new Refusal(400, "The request is not valid JSON.");
  }
}

/**
 * Reads a body and never holds more than the limit in memory.
 * @param {IncomingMessage} request
 * @param {number} limit
 * @param {string} tooBig  What to say when there is more.
 * @returns {Promise<Buffer>}
 */
function readBody(request, limit, tooBig) {
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */
    const chunks = [];
    let size = 0;
    const refuse = () => reject(new Refusal(413, tooBig));
    if (Number(request.headers["content-length"]) > limit + MAX_EXTRA) return refuse();
    request.on("data", (/** @type {Buffer} */ chunk) => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
      else chunks.length = 0;
      if (size > limit + MAX_EXTRA) refuse();
    });
    request.on("end", () => (size > limit ? refuse() : resolve(Buffer.concat(chunks))));
    const cutOff = () => reject(new Refusal(400, "The request was cut off."));
    request.on("close", cutOff);
    request.on("error", cutOff);
  });
}

/** @param {ServerResponse} response @param {number} status @param {unknown} body */
function sendJson(response, status, body) {
  response.statusCode = status;
  // The rest of a body that was too big may still be on its way.
  if (status === 413) response.setHeader("Connection", "close");
  sendBytes(response, "application/json; charset=utf-8", Buffer.from(JSON.stringify(body)));
}

/** @param {ServerResponse} response @param {string} type @param {Buffer} body */
function sendBytes(response, type, body) {
  response.setHeader("Content-Type", type);
  response.setHeader("Content-Length", body.length);
  response.end(body);
}
