// The screenshots of each step: loading, uploading one after another, trying again, removing.
import { Refused } from "./answers.js";

/** @typedef {{ name: string | null, url: string | null, state: "loading" | "ready" | "saving" | "failed", image: Blob | null, refused: number | null }} Shot */

export const SHOT_LIMIT = 10;
const SIZE_LIMIT = 10 * 1024 * 1024;
export const SHOT_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

/** What is wrong with an image, before it is sent. @param {{ type: string, size: number }} image @param {number} have */
export function problem(image, have) {
  if (!SHOT_TYPES.includes(image.type)) return "shotType";
  if (image.size > SIZE_LIMIT) return "shotSize";
  if (have >= SHOT_LIMIT) return "shotCount";
  return null;
}

/**
 * The text for an upload the server refused. Its own sentence is in English, so the page goes by the status.
 * @param {number} status
 * @param {number} have
 */
export function refusal(status, have) {
  if (status === 413) return "shotSize";
  if (status === 415) return "shotType";
  if (status === 409) return "alreadySent";
  return status === 400 && have > SHOT_LIMIT ? "shotCount" : "refused";
}

export class Shots {
  /** @type {Map<string, Shot[]>} */
  #lists = new Map();
  /** @type {Map<string, Promise<string>>} */
  #pictures = new Map();
  #queue = Promise.resolve();
  /** @type {Set<Promise<unknown>>} */
  #removals = new Set();
  #api;
  #onChange;

  /** @param {Pick<import("./client.js").Client, "addShot" | "removeShot" | "shot">} api @param {(id: string) => void} onChange */
  constructor(api, onChange) {
    this.#api = api;
    this.#onChange = onChange;
  }

  /** The images the server already has. @param {string} id @param {string[]} names */
  known(id, names) {
    this.#lists.set(id, names.map((name) => ({ name, url: null, state: "loading", image: null, refused: null })));
  }

  /** @param {string} id @returns {readonly Shot[]} */
  of(id) {
    return this.#lists.get(id) ?? [];
  }

  /** Images that are not on the server yet. */
  get unsaved() {
    return [...this.#lists.values()].flat().filter((shot) => shot.state === "saving" || shot.state === "failed").length;
  }

  /** Fetches the pictures of one step that are still missing. @param {string} id */
  load(id) {
    for (const shot of this.of(id)) {
      if (shot.state !== "loading" || !shot.name) continue;
      this.picture(shot.name).then((url) => {
        shot.url = url;
        shot.state = "ready";
        this.#onChange(id);
      }, () => {});
    }
  }

  /** An address for an image. An <img> cannot send the key itself. @param {string} name */
  picture(name) {
    let picture = this.#pictures.get(name);
    if (!picture) {
      picture = this.#api.shot(name).then((image) => URL.createObjectURL(image));
      picture.catch(() => this.#pictures.delete(name));
      this.#pictures.set(name, picture);
    }
    return picture;
  }

  /** @param {string} id @param {Blob} image */
  add(id, image) {
    /** @type {Shot} */
    const shot = { name: null, url: URL.createObjectURL(image), state: "saving", image, refused: null };
    this.#lists.set(id, [...this.of(id), shot]);
    return this.#upload(id, shot);
  }

  /** @param {string} id @param {Shot} shot */
  retry(id, shot) {
    shot.state = "saving";
    return this.#upload(id, shot);
  }

  /** Resolves once every upload and removal so far has ended, well or badly. */
  async settled() {
    await Promise.all([this.#queue, ...this.#removals]);
    return this.unsaved === 0;
  }

  /** @param {string} id @param {Shot} shot @returns {Promise<boolean>} whether it was removed */
  remove(id, shot) {
    const removal = this.#remove(id, shot).finally(() => this.#removals.delete(removal));
    this.#removals.add(removal);
    return removal;
  }

  /** @param {string} id @param {Shot} shot */
  async #remove(id, shot) {
    if (shot.name) {
      try {
        await this.#api.removeShot(id, shot.name);
      } catch (error) {
        if (!(error instanceof Refused && error.status === 404)) return false;
      }
    }
    this.#lists.set(id, this.of(id).filter((other) => other !== shot));
    if (shot.url) URL.revokeObjectURL(shot.url);
    if (shot.name) this.#pictures.delete(shot.name);
    this.#onChange(id);
    return true;
  }

  /** @param {string} id @param {Shot} shot @returns {Promise<boolean>} whether it was saved */
  #upload(id, shot) {
    this.#onChange(id);
    const done = this.#queue.then(async () => {
      // Removed while it waited for its turn.
      if (!shot.image || !this.of(id).includes(shot)) return false;
      try {
        shot.name = (await this.#api.addShot(id, shot.image)).name;
        shot.state = "ready";
      } catch (error) {
        shot.state = "failed";
        shot.refused = error instanceof Refused ? error.status : null;
      }
      // Removed while it was on its way: take it off the server as well.
      if (!this.of(id).includes(shot)) {
        if (shot.name) await this.#api.removeShot(id, shot.name).catch(() => {});
        return false;
      }
      this.#onChange(id);
      return shot.state === "ready";
    });
    this.#queue = done.then(() => {});
    return done;
  }
}
