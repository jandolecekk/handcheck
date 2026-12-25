// Talks to the local server. The key comes from the address after #, so it never reaches a log.
import { Refused } from "./answers.js";

/** @typedef {import("./answers.js").Answer} Answer */
/** @typedef {import("./answers.js").Draft} Draft */
/** @typedef {import("./answers.js").Session} Session */
/** @typedef {import("./answers.js").Results} Results */

/** @param {string} key */
export function createClient(key) {
  /** @param {string} path @param {RequestInit} [options] @param {number} [patience] */
  const request = async (path, options = {}, patience = 10_000) => {
    const response = await fetch(`/api/${path}`, {
      ...options,
      headers: { ...options.headers, "x-handcheck-key": key },
      signal: AbortSignal.timeout(patience),
    });
    if (response.ok) return response;
    const body = await response.json().catch(() => ({}));
    const why = typeof body.error === "string" ? body.error : `${response.status}`;
    // A server that fell over may answer next time; a refusal will stay a refusal.
    throw response.status >= 500 ? new Error(why) : new Refused(response.status, why);
  };
  const answer = (/** @type {string} */ id) => `answers/${encodeURIComponent(id)}`;

  return {
    /** @returns {Promise<Session>} */
    session: async () => (await request("session")).json(),

    /** `leaving` lets the request outlive the page. @param {string} id @param {Draft} draft @param {boolean} [leaving] */
    save: async (id, draft, leaving = false) => {
      await request(answer(id), {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ verdict: draft.verdict, note: draft.note }),
        keepalive: leaving,
      });
    },

    /** The note outside the steps. @param {string} note @param {boolean} [leaving] */
    saveComment: async (note, leaving = false) => {
      await request("comment", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ note }),
        keepalive: leaving,
      });
    },

    /** @param {string} id @param {Blob} image @returns {Promise<{ answer: Answer, name: string }>} */
    addShot: async (id, image) =>
      (await request(`${answer(id)}/shots`, { method: "POST", headers: { "content-type": image.type }, body: image }, 60_000)).json(),

    /** @param {string} name */
    shot: async (name) => (await request(`shots/${encodeURIComponent(name)}`, {}, 60_000)).blob(),

    /** @param {string} id @param {string} name */
    removeShot: async (id, name) => {
      await request(`${answer(id)}/shots/${encodeURIComponent(name)}`, { method: "DELETE" });
    },

    /** @returns {Promise<Results>} */
    send: async () => (await (await request("send", { method: "POST" }, 30_000)).json()).results,
  };
}

/** @typedef {ReturnType<typeof createClient>} Client */
