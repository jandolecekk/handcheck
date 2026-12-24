// The command line with stand-ins for the parts the test names in the environment.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { main } from "../../src/cli.js";

const { FAKE_WEB, FAKE_PARTS = "", FAKE_BROWSER } = process.env;

process.exitCode = await main(process.argv.slice(2), {
  webDir: FAKE_WEB,
  load: (file) => import(pathToFileURL(path.join(FAKE_PARTS, file)).href),
  // Never the real browser: it belongs to whoever runs the tests.
  browse: (url, onFailure) => (FAKE_BROWSER ? writeFileSync(FAKE_BROWSER, url) : onFailure()),
});
