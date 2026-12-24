// The command line with stand-ins for the parts the test names in the environment.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { main } from "../../src/cli.js";

const { FAKE_WEB, FAKE_PARTS = "" } = process.env;

process.exitCode = await main(process.argv.slice(2), {
  webDir: FAKE_WEB,
  load: (file) => import(pathToFileURL(path.join(FAKE_PARTS, file)).href),
});
