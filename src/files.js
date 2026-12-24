import { randomBytes } from "node:crypto";
import { renameSync, rmSync, writeFileSync } from "node:fs";

/** The code of a system error, such as "ENOENT". @param {unknown} error */
export const codeOf = (error) => (error instanceof Error && "code" in error ? String(error.code) : "unknown error");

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
    writeFileSync(temporary, content, { flush: true, mode: 0o600 });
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
