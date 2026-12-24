import { randomBytes } from "node:crypto";
import { lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

/** The code of a system error, such as "ENOENT". @param {unknown} error */
export const codeOf = (error) => (error instanceof Error && "code" in error ? String(error.code) : "unknown error");

/** A link, a device or something far too big sits where one of our files should be. */
export class UnusableFileError extends Error {}

/**
 * Reads a plain file of a sane size. A repository can carry a link that leads to a private file or to a device
 * that never ends, so nothing is opened before a look at what it is.
 * @param {string} file
 * @param {number} limit  In bytes.
 */
export function readPlain(file, limit) {
  const stat = lstatSync(file);
  if (!stat.isFile()) throw new UnusableFileError(`${file} is a link or not a plain file, so it was not opened.`);
  if (stat.size > limit) throw new UnusableFileError(`${file} is bigger than ${Math.round(limit / 1024)} KB, so it was not opened.`);
  return readFileSync(file);
}

/** Refuses a link or a file in place of a folder. A folder that is not there is fine. @param {string} dir */
export function refuseFakeFolder(dir) {
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (stat && !stat.isDirectory()) {
    throw new UnusableFileError(`${dir} is a link or not a folder. Remove it and run the command again.`);
  }
}

const RENAME_TRIES = 6;

/**
 * Replaces a file in one step, so nobody ever sees half of it and a crash leaves the old one.
 * @param {string} file
 * @param {string} content
 */
export function writeWhole(file, content) {
  const temporary = `${file}.${process.pid}-${randomBytes(4).toString("hex")}.tmp`;
  try {
    // Only for the owner: one of the files holds the address with the key.
    writeFileSync(temporary, content, { flag: "wx", flush: true, mode: 0o600 });
    renameWithPatience(temporary, file);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/** On Windows a rename fails while an antivirus or another reader has the file open. @param {string} from @param {string} to */
function renameWithPatience(from, to) {
  for (let attempt = 1; ; attempt++) {
    try {
      return renameSync(from, to);
    } catch (error) {
      if (attempt === RENAME_TRIES || !["EPERM", "EACCES", "EBUSY"].includes(codeOf(error))) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, attempt * 20);
    }
  }
}
