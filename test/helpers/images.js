const after = Buffer.from("the rest of the picture");

/** The first bytes of each supported kind, enough to be recognised. */
export const images = {
  png: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), after]),
  jpg: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), after]),
  gif: Buffer.concat([Buffer.from("GIF89a"), after]),
  webp: Buffer.concat([Buffer.from("RIFF\x10\x00\x00\x00WEBP", "latin1"), after]),
};
