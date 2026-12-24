/** Types of pictures by file extension. */
export const IMAGE_TYPES = /** @type {const} */ ({
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
});

/**
 * Tells the kind of a picture from its first bytes. What the request claims to send does not matter.
 * @param {Uint8Array} bytes
 * @returns {keyof typeof IMAGE_TYPES | null}
 */
export function imageKind(bytes) {
  const start = Buffer.from(bytes.subarray(0, 12)).toString("latin1");
  if (start.startsWith("\x89PNG\r\n\x1a\n")) return "png";
  if (start.startsWith("\xff\xd8\xff")) return "jpg";
  if (start.startsWith("GIF87a") || start.startsWith("GIF89a")) return "gif";
  if (start.startsWith("RIFF") && start.slice(8) === "WEBP") return "webp";
  return null;
}
