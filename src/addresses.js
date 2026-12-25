import http from "node:http";
import https from "node:https";
import { codeOf } from "./files.js";

/** @import { Step } from "./types.js" */

/** A dev server may build the page only when somebody asks for it. */
const PATIENCE = 15_000;

/** Is it this computer? handcheck asks nobody else, so a plan cannot make it call out. @param {URL} url */
export const isLocal = ({ hostname }) =>
  hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "[::1]" || /^127(?:\.\d+){3}$/.test(hostname);

/**
 * Asks every local address of the steps once.
 * @param {Step[]} steps
 * @param {{ patience?: number }} [options]
 * @returns {Promise<{ failed: string[], answered: number, elsewhere: string[] }>}
 */
export async function checkAddresses(steps, { patience = PATIENCE } = {}) {
  /** Where each address is used first. @type {Map<string, string>} */
  const places = new Map();
  for (const [i, step] of steps.entries()) {
    for (const field of /** @type {const} */ (["url", "beforeUrl"])) {
      const address = step[field];
      if (address === undefined) continue;
      const url = new URL(address);
      url.hash = "";
      if (!places.has(url.href)) places.set(url.href, `steps[${i}].${field}`);
    }
  }
  const local = [...places].filter(([href]) => isLocal(new URL(href)));
  const problems = await Promise.all(local.map(async ([href, place]) => {
    const problem = await ask(new URL(href), patience);
    return problem && `${place}: ${href} ${problem}`;
  }));
  const failed = problems.filter((problem) => problem !== null);
  return {
    failed,
    answered: local.length - failed.length,
    elsewhere: [...places.keys()].filter((href) => !isLocal(new URL(href))),
  };
}

/**
 * What is wrong with an address, or null. A redirect or a sign-in is an answer; a missing page or a crash is not.
 * @param {URL} url
 * @param {number} patience
 * @returns {Promise<string | null>}
 */
function ask(url, patience) {
  return new Promise((resolve) => {
    const secure = url.protocol === "https:";
    const request = (secure ? https : http).request({
      // Browsers know that every name under .localhost is this computer, the system often does not.
      hostname: url.hostname.endsWith(".localhost") ? "localhost" : url.hostname.replace(/^\[|\]$/g, ""),
      port: url.port || (secure ? 443 : 80),
      path: url.pathname + url.search,
      headers: { host: url.host, accept: "text/html,*/*" },
      agent: false,
      // A dev server signs its own certificate, and the request never leaves this computer.
      ...(secure ? { rejectUnauthorized: false } : {}),
    });
    const timer = setTimeout(() => {
      resolve(`did not answer in ${patience / 1000} s`);
      request.destroy();
    }, patience);
    request.once("response", ({ statusCode = 0 }) => {
      clearTimeout(timer);
      resolve(statusCode === 404 || statusCode === 410 || statusCode >= 500 ? `answers with ${statusCode}` : null);
      request.destroy();
    });
    request.on("error", (error) => {
      clearTimeout(timer);
      resolve(`does not answer (${codeOf(error) ?? error.message})`);
    });
    request.end();
  });
}
